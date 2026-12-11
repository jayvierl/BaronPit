import styles from "./thread-icon.module.css";

const paths = {
  shield: "M12 3 4 6v5c0 5 4 8 8 10 4-2 8-5 8-10V6l-8-3Z",
  item: "m12 3 8 6-8 12L4 9l8-6ZM4 9h16",
  builds: "m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5",
  duo: "M14 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM4 20c0-7 14-7 14 0M17 5a3 3 0 0 1 0 6m1 3c2 .5 3 2 3 4",
  notebook: "M5 4h14v16H5zM8 4v16m3-11h5m-5 4h4",
  heart: "M20.8 4.9a5.5 5.5 0 0 0-7.8 0L12 6l-1.1-1.1a5.5 5.5 0 1 0-7.8 7.8l8 8a1.2 1.2 0 0 0 1.8 0l8-8a5.5 5.5 0 0 0-.1-7.8z",
  reply: "M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5Z",
  repost: "m2 8 4-4 4 4M6 4v10a3 3 0 0 0 3 3h3m10-1-4 4-4-4m4 4V10a3 3 0 0 0-3-3h-3",
  quote: "M9 10H4v6h6v-6C10 7 9 6 7 5m12 5h-5v6h6v-6c0-3-1-4-3-5",
  share: "m21 3-7.4 18-3.1-8.2L3 9.5 21 3Zm-10.5 9.8L21 3",
  save: "M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z",
  reactions: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 14.5c2.2 3 5.8 3 8 0M8.5 9h.1m6.8 0h.1",
  more: "M5 12h.1m6.9 0h.1m6.9 0h.1",
  forward: "m10.5 5 7 7-7 7M17 12H3",
  back: "m13.5 5-7 7 7 7M7 12h14",
};

export function ThreadIcon({ name, filled = false }: { name: keyof typeof paths; filled?: boolean }) {
  return <svg viewBox="0 0 24 24" className={styles.icon} fill={filled ? "currentColor" : "none"} aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}
