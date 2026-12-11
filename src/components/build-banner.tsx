import type { ReactNode } from "react";
import { splashUrl } from "@/lib/pure";
import styles from "./build-banner.module.css";

export function BuildBanner({ champion, children }: { champion: string; children: ReactNode }) {
  return <header className={styles.banner} style={{ backgroundImage:
    `linear-gradient(90deg, #101019dd, #10101955), linear-gradient(0deg, #101019d9, transparent), url("${splashUrl(encodeURIComponent(champion))}")` }}>
    {children}
  </header>;
}
