import { supabase } from "@/integrations/supabase/client";
import type { ChatPrefs } from "./session";

export type MatchResult = {
  roomId: string;
  partnerSession: string;
  isInitiator: boolean;
};

/**
 * Atomic-ish matching: try to find an unmatched compatible peer and claim it.
 * If none found, insert ourselves and wait via realtime subscription.
 */
export async function findOrWaitMatch(
  sessionId: string,
  prefs: ChatPrefs,
  onMatched: (m: MatchResult) => void,
  signal: AbortSignal,
): Promise<() => void> {
  // 1. Cleanup any old entry for this session
  await supabase.from("waiting_users").delete().eq("session_id", sessionId);

  // 2. Look for compatible unmatched peer
  let query = supabase
    .from("waiting_users")
    .select("*")
    .is("matched_with", null)
    .neq("session_id", sessionId)
    .order("created_at", { ascending: true })
    .limit(10);

  const { data: candidates } = await query;

  if (candidates && candidates.length > 0) {
    // Pick first compatible
    const compatible = candidates.find((c) => isCompatible(c, prefs));
    if (compatible) {
      const roomId = crypto.randomUUID();
      // Try to claim this peer atomically
      const { data: claimed, error } = await supabase
        .from("waiting_users")
        .update({ matched_with: sessionId, room_id: roomId, is_initiator: false })
        .eq("id", compatible.id)
        .is("matched_with", null)
        .select()
        .single();

      if (!error && claimed) {
        if (signal.aborted) return () => {};
        onMatched({ roomId, partnerSession: compatible.session_id, isInitiator: true });
        return () => {};
      }
    }
  }

  // 3. Add self to queue
  await supabase.from("waiting_users").insert({
    session_id: sessionId,
    gender: prefs.gender,
    looking_for: prefs.lookingFor,
    country: prefs.country || null,
    interests: prefs.interests,
  });

  // 4. Subscribe to updates on our row
  const channel = supabase
    .channel(`wait:${sessionId}`)
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "waiting_users", filter: `session_id=eq.${sessionId}` },
      (payload) => {
        const row = payload.new as any;
        if (row.matched_with && row.room_id) {
          onMatched({
            roomId: row.room_id,
            partnerSession: row.matched_with,
            isInitiator: row.is_initiator ?? false,
          });
        }
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
    supabase.from("waiting_users").delete().eq("session_id", sessionId).then(() => {});
  };
}

function isCompatible(peer: any, me: ChatPrefs): boolean {
  // Check my preference for them
  if (me.lookingFor !== "any" && peer.gender !== "any" && peer.gender !== me.lookingFor) return false;
  // Check their preference for me
  if (peer.looking_for !== "any" && me.gender !== "any" && peer.looking_for !== me.gender) return false;
  return true;
}

export async function leaveQueue(sessionId: string) {
  await supabase.from("waiting_users").delete().eq("session_id", sessionId);
}
