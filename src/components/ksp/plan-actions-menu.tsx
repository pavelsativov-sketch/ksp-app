"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import m from "./plan-actions-menu.module.css";

/**
 * Выпадающее меню действий в шапке урока («Скачать ▾», «Ещё ▾»).
 *
 * Внутри могут быть ссылки и готовые кнопки с собственными диалогами
 * (шаблон, BilimClass, удаление): меню не закрывается от кликов внутри,
 * только от клика снаружи, Escape или перехода по ссылке.
 */
export function PlanActionsMenu({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = () => {
      if (ref.current) ref.current.open = false;
    };
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.open) return;
      const target = event.target as Node;
      // Диалоги кнопок рендерятся порталом в body: клик в них не закрывает меню-источник.
      if (ref.current.contains(target) || (target instanceof Element && target.closest("[role='dialog']"))) return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !ref.current?.open) return;
      close();
      ref.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <details ref={ref} className={m.menu}>
      <summary className={m.trigger}>
        {icon}
        {label}
        <ChevronDown aria-hidden="true" className={m.chevron} />
      </summary>
      <div
        className={m.panel}
        onClick={(event) => {
          // Ссылка или скачивание — действие выполнено, меню больше не нужно.
          if ((event.target as Element).closest("a") && ref.current) ref.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}

/** Разделитель групп внутри меню; danger — для необратимых действий. */
export function PlanMenuGroup({ children, danger = false }: { children: ReactNode; danger?: boolean }) {
  return <div className={danger ? `${m.group} ${m.danger}` : m.group}>{children}</div>;
}
