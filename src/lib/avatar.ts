/** Oyuncunun profil fotoğrafının herkese açık adresi. Fotoğraf yoksa resim yüklenemez ve baş harf gösterilir. */
export function avatarUrl(playerId: string, version?: number): string {
  const base = import.meta.env["VITE_SUPABASE_URL"] as string;
  return `${base}/storage/v1/object/public/avatars/${playerId}.webp${version ? `?v=${version}` : ""}`;
}
