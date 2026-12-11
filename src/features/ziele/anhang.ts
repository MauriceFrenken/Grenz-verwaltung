/** Hilfen zum Hochladen von Anhängen an Gesprächsnotizen. */

import { ANHANG_MAX_BYTES } from "@/lib/okr/gespraeche";

export async function anhangHochladen(
  token: string,
  gespraechId: string,
  datei: File,
): Promise<void> {
  if (datei.size > ANHANG_MAX_BYTES)
    throw new Error(`„${datei.name}“ ist größer als 3 MB.`);
  const puffer = new Uint8Array(await datei.arrayBuffer());
  let binaer = "";
  for (let i = 0; i < puffer.length; i += 0x8000)
    binaer += String.fromCharCode(...puffer.subarray(i, i + 0x8000));
  const { anhangHochladenFn } = await import("@/lib/okr/gespraeche-server-fn");
  await anhangHochladenFn({
    data: {
      supabaseAccessToken: token,
      gespraechId,
      name: datei.name,
      typ: datei.type,
      base64: btoa(binaer),
    },
  });
}
