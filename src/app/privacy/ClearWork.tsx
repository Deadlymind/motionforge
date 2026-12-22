"use client";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { Film } from "@/film/types";
import { plural, t } from "@/i18n";
import { readKey, removeKey, toast } from "@/kit";
import { Library } from "@/player/library";
import { useLocale } from "@/use-locale";

type Kept = { film: Film; at: number } | null;

/** Shows what this browser keeps, and forgets it on request. */
export function ClearWork() {
  const language = useLocale();
  const [kept, setKept] = useState<Kept | undefined>(undefined);
  useEffect(() => {
    void readKey<{ at: number; value: { film: Film } }>("editor")
      .then((saved) => setKept(saved ? { film: saved.value.film, at: saved.at } : null))
      .catch(() => setKept(null));
  }, []);
  const clear = async () => {
    if (await Library.inUse()) {
      toast.error(t("A film is open in another tab."), { id: "clear", description: t("Close that tab first. Otherwise it would keep its film again.") });
      return;
    }
    // The version of another tab goes with it.
    await Promise.all([removeKey("editor").catch(() => undefined), removeKey("handover").catch(() => undefined), Library.clear()]);
    setKept(null);
    toast.success(t("Your film, its pictures and its music were removed from this browser."), { id: "clear" });
  };
  return (
    <div className="clear-work" aria-live="polite">
      <p>
        {kept
          ? plural(kept.film.shots.length, "This browser keeps a film with {count} shot, last changed on {date}.", "This browser keeps a film with {count} shots, last changed on {date}.", {
              date: new Date(kept.at).toLocaleDateString(language, { day: "numeric", month: "long", year: "numeric" }),
            })
          : kept === null
            ? t("This browser keeps no film at the moment.")
            : t("Looking for a saved film…")}
      </p>
      {kept ? (
        <button type="button" className="key" onClick={() => void clear()}>
          <Trash2 size={18} aria-hidden="true" />
          {t("Clear saved work")}
        </button>
      ) : null}
    </div>
  );
}
