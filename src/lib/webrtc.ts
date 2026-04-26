import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export type PeerConn = {
  pc: RTCPeerConnection;
  channel: RealtimeChannel;
  sendMessage: (text: string) => boolean;
  close: () => void;
};

export async function createPeer(opts: {
  roomId: string;
  selfId: string;
  partnerId: string;
  isInitiator: boolean;
  localStream: MediaStream;
  onRemoteStream: (s: MediaStream) => void;
  onConnectionChange?: (state: RTCPeerConnectionState) => void;
  onChatMessage?: (text: string) => void;
  onChatReady?: () => void;
}): Promise<PeerConn> {
  const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

  // Add local tracks
  opts.localStream.getTracks().forEach((t) => pc.addTrack(t, opts.localStream));

  const remote = new MediaStream();
  pc.ontrack = (ev) => {
    ev.streams[0].getTracks().forEach((t) => remote.addTrack(t));
    opts.onRemoteStream(remote);
  };

  pc.onconnectionstatechange = () => opts.onConnectionChange?.(pc.connectionState);

  // ===== Data channel for text chat =====
  let dataChannel: RTCDataChannel | null = null;

  const wireDataChannel = (dc: RTCDataChannel) => {
    dataChannel = dc;
    dc.onopen = () => opts.onChatReady?.();
    dc.onmessage = (ev) => {
      try {
        const msg = typeof ev.data === "string" ? ev.data : "";
        if (msg) opts.onChatMessage?.(msg);
      } catch {}
    };
  };

  if (opts.isInitiator) {
    // Initiator creates the channel
    wireDataChannel(pc.createDataChannel("chat", { ordered: true }));
  } else {
    pc.ondatachannel = (ev) => wireDataChannel(ev.channel);
  }

  // ===== Signaling via Supabase Realtime =====
  const channelName = `room:${opts.roomId}`;
  const channel = supabase.channel(channelName, { config: { broadcast: { self: false } } });

  pc.onicecandidate = (ev) => {
    if (ev.candidate) {
      channel.send({ type: "broadcast", event: "ice", payload: { from: opts.selfId, candidate: ev.candidate.toJSON() } });
    }
  };

  channel.on("broadcast", { event: "offer" }, async ({ payload }) => {
    if (payload.from === opts.selfId) return;
    await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    channel.send({ type: "broadcast", event: "answer", payload: { from: opts.selfId, sdp: answer } });
  });

  channel.on("broadcast", { event: "answer" }, async ({ payload }) => {
    if (payload.from === opts.selfId) return;
    if (pc.signalingState === "have-local-offer") {
      await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
    }
  });

  channel.on("broadcast", { event: "ice" }, async ({ payload }) => {
    if (payload.from === opts.selfId) return;
    try {
      await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
    } catch (e) { console.warn("ICE add failed", e); }
  });

  channel.on("broadcast", { event: "bye" }, ({ payload }) => {
    if (payload.from === opts.selfId) return;
    opts.onConnectionChange?.("closed");
  });

  await new Promise<void>((resolve) => {
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") resolve();
    });
  });

  if (opts.isInitiator) {
    setTimeout(async () => {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      channel.send({ type: "broadcast", event: "offer", payload: { from: opts.selfId, sdp: offer } });
    }, 500);
  }

  const sendMessage = (text: string): boolean => {
    if (dataChannel?.readyState === "open") {
      dataChannel.send(text);
      return true;
    }
    return false;
  };

  const close = () => {
    try { channel.send({ type: "broadcast", event: "bye", payload: { from: opts.selfId } }); } catch {}
    try { dataChannel?.close(); } catch {}
    try { pc.close(); } catch {}
    supabase.removeChannel(channel);
  };

  return { pc, channel, sendMessage, close };
}
