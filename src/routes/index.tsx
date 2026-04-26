import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Video, Shield, Globe2, Sparkles } from "lucide-react";
import { getPrefs, savePrefs, type ChatPrefs } from "@/lib/session";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "VibeCam — Videochat anonima con sconosciuti" },
      { name: "description", content: "Connettiti in videochat con persone da tutto il mondo. Anonimo, gratis, con filtri per genere, paese e interessi." },
      { property: "og:title", content: "VibeCam — Videochat anonima" },
      { property: "og:description", content: "Videochat random con sconosciuti, filtri smart, 100% anonimo." },
    ],
  }),
  component: Landing,
});

function Landing() {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState<ChatPrefs>({
    gender: "any",
    lookingFor: "any",
    country: "",
    interests: [],
    ageConfirmed: false,
  });
  const [interestInput, setInterestInput] = useState("");

  useEffect(() => {
    const saved = getPrefs();
    if (saved) setPrefs(saved);
  }, []);

  const addInterest = () => {
    const v = interestInput.trim().toLowerCase();
    if (v && !prefs.interests.includes(v) && prefs.interests.length < 5) {
      setPrefs({ ...prefs, interests: [...prefs.interests, v] });
      setInterestInput("");
    }
  };

  const start = () => {
    if (!prefs.ageConfirmed) return;
    savePrefs(prefs);
    navigate({ to: "/chat" });
  };

  return (
    <div className="min-h-screen">
      <header className="container mx-auto px-4 py-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="size-9 rounded-xl bg-gradient-hero shadow-glow flex items-center justify-center">
            <Video className="size-5 text-primary-foreground" />
          </div>
          <span className="text-xl font-bold tracking-tight">VibeCam</span>
        </div>
        <span className="text-xs text-muted-foreground hidden sm:inline">100% anonimo · 18+</span>
      </header>

      <main className="container mx-auto px-4 pb-16">
        <section className="text-center max-w-3xl mx-auto pt-8 pb-12">
          <h1 className="text-4xl sm:text-6xl font-bold tracking-tight leading-tight">
            Incontra <span className="text-gradient-hero">sconosciuti</span><br />in videochat
          </h1>
          <p className="mt-5 text-base sm:text-lg text-muted-foreground max-w-xl mx-auto">
            Premi start, vieni abbinato istantaneamente. Niente account, niente tracce.
            Filtra per genere, paese e interessi.
          </p>
          <div className="mt-8 flex items-center justify-center gap-6 text-sm text-muted-foreground flex-wrap">
            <div className="flex items-center gap-2"><Shield className="size-4 text-primary" /> Anonimo</div>
            <div className="flex items-center gap-2"><Globe2 className="size-4 text-primary" /> Globale</div>
            <div className="flex items-center gap-2"><Sparkles className="size-4 text-primary" /> Match smart</div>
          </div>
        </section>

        <Card className="max-w-xl mx-auto p-6 sm:p-8 bg-card/80 backdrop-blur shadow-card border-border/60">
          <h2 className="text-xl font-semibold mb-5">Le tue preferenze</h2>
          <div className="grid gap-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Io sono</Label>
                <Select value={prefs.gender} onValueChange={(v) => setPrefs({ ...prefs, gender: v as ChatPrefs["gender"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="male">Uomo</SelectItem>
                    <SelectItem value="female">Donna</SelectItem>
                    <SelectItem value="other">Altro</SelectItem>
                    <SelectItem value="any">Non specificato</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>Cerco</Label>
                <Select value={prefs.lookingFor} onValueChange={(v) => setPrefs({ ...prefs, lookingFor: v as ChatPrefs["lookingFor"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Chiunque</SelectItem>
                    <SelectItem value="male">Uomini</SelectItem>
                    <SelectItem value="female">Donne</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-2">
              <Label>Paese (opzionale)</Label>
              <Input
                placeholder="es. Italia, Spagna, Brasile…"
                value={prefs.country}
                onChange={(e) => setPrefs({ ...prefs, country: e.target.value })}
              />
            </div>

            <div className="grid gap-2">
              <Label>Interessi (max 5)</Label>
              <div className="flex gap-2">
                <Input
                  placeholder="musica, gaming, viaggi…"
                  value={interestInput}
                  onChange={(e) => setInterestInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addInterest())}
                />
                <Button type="button" variant="secondary" onClick={addInterest}>+</Button>
              </div>
              {prefs.interests.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-1">
                  {prefs.interests.map((i) => (
                    <button
                      key={i}
                      onClick={() => setPrefs({ ...prefs, interests: prefs.interests.filter((x) => x !== i) })}
                      className="text-xs px-3 py-1 rounded-full bg-secondary hover:bg-destructive/30 transition-colors"
                    >
                      {i} ✕
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="flex items-start gap-3 p-3 rounded-lg bg-secondary/50 border border-border cursor-pointer">
              <Checkbox
                checked={prefs.ageConfirmed}
                onCheckedChange={(c) => setPrefs({ ...prefs, ageConfirmed: !!c })}
                className="mt-0.5"
              />
              <span className="text-sm text-muted-foreground">
                Confermo di avere <span className="text-foreground font-medium">18 anni o più</span> e accetto le regole della community (no nudità, no minori, no comportamenti illeciti).
              </span>
            </label>

            <Button
              size="lg"
              className="bg-gradient-hero hover:opacity-90 text-primary-foreground font-semibold text-lg h-14 shadow-glow animate-pulse-glow"
              disabled={!prefs.ageConfirmed}
              onClick={start}
            >
              <Video className="size-5 mr-2" /> Inizia ora
            </Button>
          </div>
        </Card>

        <p className="text-center text-xs text-muted-foreground mt-8 max-w-md mx-auto">
          Le segnalazioni vengono prese sul serio. Comportamenti inappropriati portano al ban immediato.
        </p>
      </main>
    </div>
  );
}
