import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Video, VideoOff, Mic, MicOff, SkipForward, Flag, X, Loader2, Send, MessageCircle } from "lucide-react";
import { getPrefs, getSessionId } from "@/lib/session";
import { findOrWaitMatch, leaveQueue, type MatchResult } from "@/lib/matching";
import { createPeer, type PeerConn } from "@/lib/webrtc";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { ReportDialog, REPORT_REASONS, type ReportPayload } from "@/components/ReportDialog";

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

type ChatMsg = {
  id: string;
  kind: "system" | "me" | "them";
  text: string;
  at: number;
};

function ChatPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>("init");
  const [errorMsg, setErrorMsg] = useState("");
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState("");
  const [chatOpen, setChatOpen] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerRef = useRef<PeerConn | null>(null);
  const cleanupQueueRef = useRef<(() => void) | null>(null);
  const sessionId = useRef<string>("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const pushMsg = useCallback((m: Omit<ChatMsg, "id" | "at">) => {
    setMessages((prev) => [...prev, { ...m, id: crypto.randomUUID(), at: Date.now() }]);
  }, []);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Init
  useEffect(() => {
    sessionId.current = getSessionId();
    const prefs = getPrefs();
    if (!prefs?.ageConfirmed) {
      navigate({ to: "/" });
      return;
    }

    pushMsg({ kind: "system", text: "Benvenuto su VibeCam. Richiesta accesso a camera e microfono…" });
    setStatus("permission");
    navigator.mediaDevices
      .getUserMedia({ video: { width: 640, height: 480 }, audio: true })
      .then((stream) => {
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        pushMsg({ kind: "system", text: "Camera e microfono attivati ✓" });
        startSearch();
      })
      .catch((e) => {
        setErrorMsg(e.message || "Permesso negato per camera/microfono");
        pushMsg({ kind: "system", text: "✗ Impossibile accedere a camera/microfono." });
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

    peerRef.current?.close();
    peerRef.current = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;

    setStatus("searching");
    setMatch(null);
    pushMsg({ kind: "system", text: "🔍 Ricerca di un partner in corso…" });

    const controller = new AbortController();
    const cleanup = await findOrWaitMatch(
      sessionId.current,
      prefs,
      async (m) => {
        if (controller.signal.aborted) return;
        setMatch(m);
        setStatus("connecting");
        pushMsg({ kind: "system", text: "Partner trovato! Stabilisco la connessione…" });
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
              pushMsg({ kind: "system", text: "✅ Connesso con sconosciuto con successo. Saluta!" });
            },
            onChatReady: () => {
              pushMsg({ kind: "system", text: "💬 Chat testuale attiva." });
            },
            onChatMessage: (text) => {
              pushMsg({ kind: "them", text });
            },
            onConnectionChange: (state) => {
              if (state === "failed" || state === "closed" || state === "disconnected") {
                if (status === "connected" || status === "connecting") {
                  pushMsg({ kind: "system", text: "👋 Lo sconosciuto si è disconnesso." });
                  toast.info("Il tuo partner ha lasciato la chat");
                  setStatus("ended");
                }
              }
            },
          });
          peerRef.current = peer;
        } catch (e: any) {
          setErrorMsg(e.message || "Connessione fallita");
          pushMsg({ kind: "system", text: "✗ Connessione fallita." });
          setStatus("error");
        }
      },
      controller.signal,
    );
    cleanupQueueRef.current = () => {
      controller.abort();
      cleanup();
    };
  }, [status, pushMsg]);

  const next = () => {
    pushMsg({ kind: "system", text: "⏭ Passo al prossimo sconosciuto…" });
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

  const openReport = () => {
    if (!match) return;
    setReportOpen(true);
  };

  const submitReport = async (payload: ReportPayload) => {
    if (!match) return;
    const reasonLabel = REPORT_REASONS.find((r) => r.value === payload.reason)?.label ?? payload.reason;
    const reasonText = payload.description
      ? `[${payload.reason}] ${reasonLabel} — ${payload.description}`
      : `[${payload.reason}] ${reasonLabel}`;
    const { error } = await supabase.from("reports").insert({
      reporter_session: sessionId.current,
      reported_session: match.partnerSession,
      reason: reasonText,
    });
    if (error) throw error;
    pushMsg({ kind: "system", text: `🚩 Segnalazione inviata (${reasonLabel}).` });
    toast.success("Segnalazione inviata. Passiamo al prossimo.");
    next();
  };

  const sendChat = () => {
    const text = draft.trim();
    if (!text || !peerRef.current) return;
    const ok = peerRef.current.sendMessage(text);
    if (ok) {
      pushMsg({ kind: "me", text });
      setDraft("");
    } else {
      toast.error("Chat non ancora disponibile");
    }
  };

  const toggleMic = () => {
    const t = localStreamRef.current?.getAudioTracks()[0];
    if (t) { t.enabled = !t.enabled; setMicOn(t.enabled); pushMsg({ kind: "system", text: t.enabled ? "🎤 Microfono attivo" : "🔇 Microfono disattivato" }); }
  };
  const toggleCam = () => {
    const t = localStreamRef.current?.getVideoTracks()[0];
    if (t) { t.enabled = !t.enabled; setCamOn(t.enabled); pushMsg({ kind: "system", text: t.enabled ? "📹 Camera attiva" : "📷 Camera disattivata" }); }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-4 py-3 border-b border-border/40">
        <button onClick={stop} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <X className="size-4" /> Esci
        </button>
        <StatusBadge status={status} />
        <button
          onClick={() => setChatOpen((v) => !v)}
          className="lg:hidden flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <MessageCircle className="size-4" /> {chatOpen ? "Nascondi" : "Chat"}
        </button>
        <div className="hidden lg:block w-12" />
      </header>

      <main className="flex-1 container mx-auto p-3 sm:p-4 grid gap-3 sm:gap-4 max-w-7xl
                       grid-cols-1 lg:grid-cols-[1fr_340px]">
        {/* Video grid */}
        <div className="grid gap-3 sm:gap-4 grid-rows-2 sm:grid-rows-1 sm:grid-cols-2 min-h-0">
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
        </div>

        {/* Chat panel */}
        <Card className={`flex-col bg-card/80 backdrop-blur border-border/60 shadow-card overflow-hidden
                          ${chatOpen ? "flex" : "hidden"} lg:flex
                          h-[50vh] lg:h-auto`}>
          <div className="px-4 py-3 border-b border-border/40 flex items-center gap-2">
            <MessageCircle className="size-4 text-primary" />
            <h3 className="text-sm font-semibold">Chat</h3>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
            {messages.map((m) => (
              <MessageBubble key={m.id} msg={m} />
            ))}
            <div ref={messagesEndRef} />
          </div>
          <div className="border-t border-border/40 p-2 flex gap-2">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), sendChat())}
              placeholder={status === "connected" ? "Scrivi un messaggio…" : "Connettiti per chattare…"}
              disabled={status !== "connected"}
              maxLength={500}
            />
            <Button
              onClick={sendChat}
              disabled={status !== "connected" || !draft.trim()}
              size="icon"
              className="bg-gradient-hero shrink-0"
            >
              <Send className="size-4" />
            </Button>
          </div>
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
            onClick={openReport}
            disabled={!match || status !== "connected"}
            className="rounded-full size-12 p-0 hover:bg-destructive/20"
            title="Segnala"
          >
            <Flag className="size-5" />
          </Button>
        </div>
      </footer>

      <ReportDialog open={reportOpen} onOpenChange={setReportOpen} onSubmit={submitReport} />
    </div>
  );
}

function MessageBubble({ msg }: { msg: ChatMsg }) {
  if (msg.kind === "system") {
    return (
      <div className="text-center">
        <span className="inline-block text-[11px] text-muted-foreground bg-secondary/50 px-2.5 py-1 rounded-full">
          {msg.text}
        </span>
      </div>
    );
  }
  const mine = msg.kind === "me";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[80%] px-3 py-2 rounded-2xl text-sm break-words ${
          mine
            ? "bg-gradient-hero text-primary-foreground rounded-br-sm"
            : "bg-secondary text-secondary-foreground rounded-bl-sm"
        }`}
      >
        {msg.text}
      </div>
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
