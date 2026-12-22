import { plural, t } from "@/i18n";
import { toast } from "@/kit";

export type LeftOut = { name: string; why: string };

/** Says what could not be used, in one message however many files there were. */
export function tellLeftOut(files: readonly LeftOut[]): void {
  if (!files.length) return;
  const [{ name, why }] = files;
  toast.error(files.length === 1 ? t("{name} was left out.", { name }) : plural(files.length, "{count} file was left out.", "{count} files were left out."), { id: "left-out", description: t(why) });
}
