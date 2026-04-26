import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Video, VideoOff, Mic, MicOff, SkipForward, Flag, X, Loader2 } from "lucide-react";
import { getPrefs, getSessionId } from "@/lib/session";
import { findOrWaitMatch, leaveQueue, type MatchResult } from "@/lib/matching";
import { createPeer, type PeerConn } from "@/lib/webrtc";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/chat")({
  head: () => ({
    meta: [
      { title: "Chat — VibeCam" },
      { name: "description", content: "Videochat live anonima." },
    ],
  }),
  component: ChatPage,
  ssr: false,
});

type Status = "init" | "permission" | "searching" | "connecting" | "connected" | "ended" | "error";

function ChatPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>("init");
  const [errorMsg, setErrorMsg] = useState("");
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<PeerConn | null>(null);
  const cleanupQueueRef = useRef<(() => void) | null>(null);
  const sessionId = useRef<string>("");

  // Init: get session + camera
  useEffect(() => {
    sessionId.current = getSessionId();
    const prefs = getPrefs();
    if (!prefs?.ageConfirmed) {
      navigate({ to: "/" });
      return;
    }

    setStatus("permission");
    navigator.mediaDevices
      .getUserMedia({ video: { width: 640, height: 480 }, audio: true })
      .then((stream) => {
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        startSearch();
      })
      .catch((e) => {
        setErrorMsg(e.message || "Permesso negato per camera/microfono");
        setStatus("error");
      });

    return () => {
      teardown();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const teardown = useCallback(() => {
    cleanupQueueRef.current?.();
    cleanupQueueRef.current = null;
    peerRef.current?.close();
    peerRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    leaveQueue(sessionId.current);
  }, []);

  const startSearch = useCallback(async () => {
    const prefs = getPrefs();
    if (!prefs || !localStreamRef.current) return;

    // Reset previous peer
    peerRef.current?.close();
    peerRef.current = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;

    setStatus("searching");
    setMatch(null);

    const controller = new AbortController();
    const cleanup = await findOrWaitMatch(
      sessionId.current,
      prefs,
      async (m) => {
        if (controller.signal.aborted) return;
        setMatch(m);
        setStatus("connecting");
        try {
          const peer = await createPeer({
            roomId: m.roomId,
            selfId: sessionId.current,
            partnerId: m.partnerSession,
            isInitiator: m.isInitiator,
            localStream: localStreamRef.current!,
            onRemoteStream: (s) => {
              if (remoteVideoRef.current) remoteVideoRef.current.srcObject = s;
              setStatus("connected");
            },
            onConnectionChange: (state) => {
              if (state === "failed" || state === "closed" || state === "disconnected") {
                if (status === "connected" || status === "connecting") {
                  toast.info("Il tuo partner ha lasciato la chat");
                  setStatus("ended");
                }
              }
            },
          });
          peerRef.current = peer;
        } catch (e: any) {
          setErrorMsg(e.message || "Connessione fallita");
          setStatus("error");
        }
      },
      controller.signal,
    );
    cleanupQueueRef.current = () => {
      controller.abort();
      cleanup();
    };
  }, [status]);

  const next = () => {
    peerRef.current?.close();
    peerRef.current = null;
    cleanupQueueRef.current?.();
    cleanupQueueRef.current = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    startSearch();
  };

  const stop = () => {
    teardown();
    navigate({ to: "/" });
  };

  const report = async () => {
    if (!match) return;
    await supabase.from("reports").insert({
      reporter_session: sessionId.current,
      reported_session: match.partnerSession,
      reason: "user_report",
    });
    toast.success("Segnalazione inviata. Passiamo al prossimo.");
    next();
  };

  const toggleMic = () => {
    const t = localStreamRef.current?.getAudioTracks()[0];
    if (t) { t.enabled = !t.enabled; setMicOn(t.enabled); }
  };
  const toggleCam = () => {
    const t = localStreamRef.current?.getVideoTracks()[0];
    if (t) { t.enabled = !t.enabled; setCamOn(t.enabled); }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-4 py-3 border-b border-border/40">
        <button onClick={stop} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <X className="size-4" /> Esci
        </button>
        <StatusBadge status={status} />
        <div className="w-12" />
      </header>

      <main className="flex-1 container mx-auto p-3 sm:p-4 grid gap-3 sm:gap-4 grid-rows-2 sm:grid-rows-1 sm:grid-cols-2 max-w-6xl">
        {/* Remote */}
        <Card className="relative overflow-hidden bg-black/60 border-border/60 shadow-card aspect-video sm:aspect-auto">
          <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
          {status !== "connected" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-card/40 backdrop-blur-sm gap-3 p-4 text-center">
              {status === "searching" && <>
                <Loader2 className="size-10 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">In cerca di un partner...</p>
              </>}
              {status === "connecting" && <>
                <Loader2 className="size-10 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">Connessione in corso...</p>
              </>}
              {status === "permission" && <>
                <Video className="size-10 text-primary" />
                <p className="text-sm text-muted-foreground">In attesa del permesso camera...</p>
              </>}
              {status === "ended" && <>
                <p className="text-sm text-muted-foreground">Chat terminata</p>
                <Button onClick={next} className="bg-gradient-hero">Trova un altro</Button>
              </>}
              {status === "error" && <>
                <p className="text-sm text-destructive">{errorMsg}</p>
                <Button onClick={() => navigate({ to: "/" })} variant="secondary">Torna alla home</Button>
              </>}
            </div>
          )}
          <div className="absolute top-3 left-3 px-2 py-1 rounded-md bg-black/60 text-xs text-white/90">
            Sconosciuto
          </div>
        </Card>

        {/* Local */}
        <Card className="relative overflow-hidden bg-black/60 border-border/60 shadow-card aspect-video sm:aspect-auto">
          <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
          {!camOn && (
            <div className="absolute inset-0 bg-card flex items-center justify-center">
              <VideoOff className="size-10 text-muted-foreground" />
            </div>
          )}
          <div className="absolute top-3 left-3 px-2 py-1 rounded-md bg-black/60 text-xs text-white/90">Tu</div>
        </Card>
      </main>

      <footer className="border-t border-border/40 p-3 sm:p-4">
        <div className="max-w-6xl mx-auto flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
          <Button size="lg" variant="secondary" onClick={toggleMic} className="rounded-full size-12 p-0">
            {micOn ? <Mic className="size-5" /> : <MicOff className="size-5 text-destructive" />}
          </Button>
          <Button size="lg" variant="secondary" onClick={toggleCam} className="rounded-full size-12 p-0">
            {camOn ? <Video className="size-5" /> : <VideoOff className="size-5 text-destructive" />}
          </Button>
          <Button
            size="lg"
            onClick={next}
            className="bg-gradient-hero hover:opacity-90 text-primary-foreground font-semibold px-6 sm:px-10 h-12 shadow-glow"
          >
            <SkipForward className="size-5 mr-2" /> Next
          </Button>
          <Button
            size="lg"
            variant="secondary"
            onClick={report}
            disabled={!match || status !== "connected"}
            className="rounded-full size-12 p-0 hover:bg-destructive/20"
            title="Segnala"
          >
            <Flag className="size-5" />
          </Button>
        </div>
      </footer>
    </div>
  );
}

function StatusBadge({ status }: { status: Status }) {
  const map: Record<Status, { label: string; cls: string }> = {
    init: { label: "Inizializzazione", cls: "bg-muted text-muted-foreground" },
    permission: { label: "Permessi…", cls: "bg-muted text-muted-foreground" },
    searching: { label: "Ricerca…", cls: "bg-primary/20 text-primary animate-pulse" },
    connecting: { label: "Connessione…", cls: "bg-primary/20 text-primary animate-pulse" },
    connected: { label: "● Live", cls: "bg-green-500/20 text-green-400" },
    ended: { label: "Terminata", cls: "bg-muted text-muted-foreground" },
    error: { label: "Errore", cls: "bg-destructive/20 text-destructive" },
  };
  const s = map[status];
  return <span className={`text-xs px-3 py-1.5 rounded-full font-medium ${s.cls}`}>{s.label}</span>;
}
