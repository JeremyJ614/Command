import Link from "next/link";
import { Icon } from "@/components/icons";
import { Clock } from "@/components/Clock";
import s from "./home.module.css";

const DOORS = [
  { to: "/social-videos", title: "Social Videos", text: "Animated maps, 3D data and moving posters.", icon: "video", g: "92, 132, 236" },
  { to: "/social-pages", title: "Social Pages", text: "Live boards and outlooks as pictures.", icon: "pages", g: "169, 139, 255" },
  { to: "/gallery", title: "Gallery", text: "Finished videos and your Morning Pack.", icon: "gallery", g: "96, 214, 160" },
  { to: "/editor", title: "Editor", text: "Tune any photo or video from your phone.", icon: "editor", g: "242, 199, 92" },
];

export default function Home() {
  return (
    <main className="wrap">
      <header className={s.hero}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo-720.webp" alt="StormSync Media" width={720} height={720} className={s.logo} />
        <h1>Jay&apos;s WX Command Suite</h1>
        <Clock />
      </header>
      <nav className={s.doors} aria-label="Studios">
        {DOORS.map((d) => (
          <Link key={d.to} href={d.to} className={`glow ${s.door}`} style={{ ["--g" as string]: d.g }}>
            <span className={s.gem}><i><Icon name={d.icon} /></i></span>
            <span>
              <b>{d.title}</b>
              <small>{d.text}</small>
            </span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
