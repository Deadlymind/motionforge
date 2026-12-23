"use client";
// The frame around every page: header, footer, and what all Loadout apps share.
import { Menu, Moon, Sun, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { type ReactNode, useRef } from "react";
import { DesignSwitch } from "@/design/DesignSwitch";
import { Kit, LoadoutButton } from "@/kit";
import { LanguageMenu } from "./language";
import { pages, product } from "./product";
import "./shell.css";

function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button type="button" className="icon-button" aria-label="Toggle theme" title="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun size={20} aria-hidden="true" className="when-dark" />
      <Moon size={20} aria-hidden="true" className="when-light" />
    </button>
  );
}

function Header() {
  const menu = useRef<HTMLDialogElement>(null);
  const here = usePathname().replace(/\/?$/, "/");
  const links = pages.map(({ href, title }) => (
    <a key={href} href={href} aria-current={here === href ? "page" : undefined}>
      {title}
    </a>
  ));
  return (
    <>
      <header className="top">
        <a href="/" className="top-name" translate="no" aria-current={here === "/" ? "page" : undefined}>
          <img src="/kit/icons/motionforge.svg" alt="" width={30} height={30} />
          <span>{product.name}</span>
        </a>
        <nav className="top-pages" aria-label="Pages">
          {links.slice(0, 3)}
        </nav>
        <div className="top-tools">
          <DesignSwitch here="new" />
          <LanguageMenu />
          <ThemeButton />
          <button type="button" className="icon-button top-menu" aria-label="Menu" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
            <Menu size={22} aria-hidden="true" />
          </button>
          <LoadoutButton />
        </div>
      </header>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog without any help */}
      <dialog
        ref={menu}
        className="drawer"
        aria-label="Menu"
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="drawer-head">
          <strong translate="no">{product.name}</strong>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => menu.current?.close()}>
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Pages">
          <a href="/" aria-current={here === "/" ? "page" : undefined}>
            Home
          </a>
          {links}
          <DesignSwitch here="new" row />
        </nav>
      </dialog>
    </>
  );
}

function Footer() {
  return (
    <footer className="end">
      <p>Files stay on your device</p>
      <nav aria-label="More">
        <a href="/privacy/">Privacy</a>
        <a href="/faq/">FAQ</a>
        <a href={product.source} target="_blank" rel="noreferrer">
          View source
        </a>
        <a href="https://deadlymind.com/en/loadout" target="_blank" rel="noreferrer" translate="no">
          Loadout
        </a>
      </nav>
    </footer>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <a href="#main" className="skip">
        Skip to workspace
      </a>
      <Header />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
      <Kit app={product.id} pages={[{ href: "/", title: "Home" }, ...pages]} />
    </ThemeProvider>
  );
}
