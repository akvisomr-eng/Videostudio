"use client";

/**
 * /locker — lemari semua proyek yang pernah dibuat.
 *
 * Halaman ini sengaja tipis: seluruh logika daftar, keterangan berkas,
 * pengurutan, dan penghapusan ada di `<ProjectLocker>` supaya juga bisa
 * ditanam di dashboard tanpa jalur kedua yang berbeda perilaku.
 */

import { useRouter } from "next/navigation";
import { ProjectLocker } from "@/components/ProjectLocker";
import { saveActiveBook } from "@/lib/book/store";

export default function LockerPage() {
  const router = useRouter();

  return (
    <ProjectLocker
      onOpenBook={(book) => {
        // jadikan buku ini "aktif" lalu buka di /buku
        saveActiveBook(book);
        router.push("/buku");
      }}
    />
  );
}
