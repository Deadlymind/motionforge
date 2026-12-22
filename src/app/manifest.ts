import { appManifest } from "@/kit/manifest";
import { product } from "./product";

export const dynamic = "force-static";
export default function manifest() {
  return appManifest(product.id, { description: product.headline, themeColor: "#282b30", backgroundColor: "#1d1f23" });
}
