import { useState } from "react";
import { z } from "zod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Flag } from "lucide-react";

export const REPORT_REASONS = [
  { value: "nudity", label: "Nudità / contenuto sessuale" },
  { value: "abuse", label: "Abuso / molestie / odio" },
  { value: "minor", label: "Sospetto minore di 18 anni" },
  { value: "spam", label: "Spam / pubblicità" },
  { value: "other", label: "Altro" },
] as const;

const reasonValues = REPORT_REASONS.map((r) => r.value) as [string, ...string[]];

const reportSchema = z.object({
  reason: z.enum(reasonValues, { message: "Seleziona un motivo" }),
  description: z.string().trim().max(500, "Massimo 500 caratteri").optional(),
});

export type ReportPayload = z.infer<typeof reportSchema>;

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSubmit: (payload: ReportPayload) => Promise<void> | void;
};

export function ReportDialog({ open, onOpenChange, onSubmit }: Props) {
  const [reason, setReason] = useState<string>("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setReason("");
    setDescription("");
    setError("");
    setSubmitting(false);
  };

  const handleSubmit = async () => {
    const result = reportSchema.safeParse({
      reason,
      description: description || undefined,
    });
    if (!result.success) {
      setError(result.error.issues[0]?.message || "Dati non validi");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(result.data);
      reset();
      onOpenChange(false);
    } catch {
      setError("Invio fallito, riprova");
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Flag className="size-4 text-destructive" /> Segnala lo sconosciuto
          </DialogTitle>
          <DialogDescription>
            Le segnalazioni sono anonime. Aiutaci a tenere VibeCam sicura.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label>Motivo</Label>
            <RadioGroup value={reason} onValueChange={setReason} className="gap-2">
              {REPORT_REASONS.map((r) => (
                <label
                  key={r.value}
                  htmlFor={`r-${r.value}`}
                  className="flex items-center gap-3 p-2.5 rounded-lg border border-border bg-secondary/30 hover:bg-secondary/60 cursor-pointer transition-colors"
                >
                  <RadioGroupItem value={r.value} id={`r-${r.value}`} />
                  <span className="text-sm">{r.label}</span>
                </label>
              ))}
            </RadioGroup>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="desc">Descrizione (opzionale)</Label>
            <Textarea
              id="desc"
              placeholder="Aggiungi dettagli che possono aiutarci…"
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 500))}
              maxLength={500}
              rows={3}
            />
            <p className="text-xs text-muted-foreground text-right">{description.length}/500</p>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
            Annulla
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || !reason}
            className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
          >
            {submitting ? "Invio…" : "Invia segnalazione"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
