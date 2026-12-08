'use client';

import React, { memo, useEffect, useState } from 'react';
import { useWorkspaceStore, type AppType } from '@/lib/store/workspace';
import {
  Globe, TerminalSquare, FolderOpen, Bot, Code2,
  LayoutGrid, MonitorPlay, Sparkles, X, Lock
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';

/**
 * Приложения дока.
 *
 * Список совпадает с рабочим столом: раньше в доке не было редактора кода,
 * хотя сам редактор существовал и открывался из файлового менеджера.
 */
const DOCK_APPS: { id: string; title: string; type: AppType; url?: string; Icon: LucideIcon }[] = [
  { id: 'ai-assistant', title: 'Журнал агента', type: 'agent-log', Icon: Bot },
  { id: 'browser-main', title: 'Браузер', type: 'browser', Icon: Globe },
  { id: 'files-main', title: 'Файлы задачи', type: 'file-manager', Icon: FolderOpen },
  { id: 'code-editor', title: 'Редактор кода', type: 'code-editor', Icon: Code2 },
  { id: 'terminal-main', title: 'Терминал', type: 'terminal', Icon: TerminalSquare },
];

const TaskbarClock = memo(function TaskbarClock() {
  const [clock, setClock] = useState({ time: '', date: '' });

  useEffect(() => {
    const update = () => {
      const now = new Date();
      setClock({
        time: now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
        date: now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }),
      });
    };
    update();
    const int = setInterval(update, 10000);
    return () => clearInterval(int);
  }, []);

  return (
    <div className="flex flex-col items-end rounded px-2 py-1 select-none" aria-label={`Время ${clock.time}, ${clock.date}`}>
      <span className="text-[11px] text-white/80 font-medium leading-tight">{clock.time}</span>
      <span className="text-[10px] text-white/50 leading-tight">{clock.date}</span>
    </div>
  );
});

export function Taskbar({ onToggleCopilot, copilotOpen }: { onToggleCopilot?: () => void, copilotOpen?: boolean }) {
  const [locking, setLocking] = useState(false);
  const windows = useWorkspaceStore((s) => s.windows);
  const activeWindowId = useWorkspaceStore((s) => s.activeWindowId);
  const openWindow = useWorkspaceStore((s) => s.openWindow);
  const focusWindow = useWorkspaceStore((s) => s.focusWindow);
  const minimizeWindow = useWorkspaceStore((s) => s.minimizeWindow);
  const minimizeAll = useWorkspaceStore((s) => s.minimizeAll);
  const closeAll = useWorkspaceStore((s) => s.closeAll);

  const handleDockClick = (app: typeof DOCK_APPS[number]) => {
    const existing = windows.find(w => w.id === app.id);
    if (existing) {
      if (activeWindowId === app.id && !existing.isMinimized) {
        minimizeWindow(app.id);
      } else {
        focusWindow(app.id);
      }
    } else {
      openWindow(app.id, app.title, app.type, app.url);
    }
  };

  return (
    <div className="h-12 bg-[#1b1640]/80 backdrop-blur-2xl border-t border-white/[0.06] flex items-center justify-between gap-2 px-3 shrink-0 relative z-[9999]">
      {/* Start/exit control stays explicit; an unlabeled icon was easy to miss. */}
      <div className="flex shrink-0 items-center gap-1 md:w-52">
        <Link href="/school" aria-label="Главное меню школы" className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/[0.08] hover:text-white" title="Вернуться в главное меню школы">
          <LayoutGrid className="size-4 text-violet-300" aria-hidden="true" />
          <span className="hidden sm:inline">Главное меню</span>
        </Link>
        <button type="button" onClick={minimizeAll} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium text-white/65 transition-colors hover:bg-white/[0.08] hover:text-white" title="Свернуть окна и показать рабочий стол" aria-label="Показать рабочий стол">
          <MonitorPlay className="size-4 text-violet-300" aria-hidden="true" />
          <span className="hidden md:inline">Рабочий стол</span>
        </button>
      </div>

      {/* Center: Dock */}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {DOCK_APPS.map(app => {
          const isOpen = windows.some(w => w.id === app.id);
          const isActive = activeWindowId === app.id;
          return (
            <button
              key={app.id}
              onClick={() => handleDockClick(app)}
              className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center transition-all relative group
                ${isActive ? 'bg-white/[0.14]' : 'hover:bg-white/[0.08]'}`}
              title={app.title}
            >
              <app.Icon className={`w-5 h-5 transition-colors ${isOpen ? 'text-white' : 'text-white/50'}`} strokeWidth={1.8} />
              {isOpen && (
                <div className={`absolute -bottom-0.5 rounded-full transition-all ${isActive ? 'w-4 h-[3px] bg-violet-400' : 'w-1.5 h-[3px] bg-white/40'}`} />
              )}
            </button>
          );
        })}

        {/* Separator */}
        <div className="w-px h-6 bg-white/10 mx-1 shrink-0" />

        {/* Закрыть всё: окна сохраняются в браузере, поэтому без этой
            кнопки рабочую область приходилось чистить по одной. */}
        {windows.length > 1 && (
          <button
            onClick={closeAll}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] text-white/50 transition-colors hover:bg-white/[0.08] hover:text-white/80"
            title="Закрыть все окна"
            aria-label="Закрыть все окна"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Running windows not in dock */}
        {windows.filter(w => !DOCK_APPS.some(d => d.id === w.id)).map(w => (
          <button
            key={w.id}
            onClick={() => {
              if (activeWindowId === w.id && !w.isMinimized) minimizeWindow(w.id);
              else focusWindow(w.id);
            }}
            className={`h-10 shrink-0 px-3 rounded-lg text-xs font-medium truncate max-w-[140px] transition-all relative
              ${activeWindowId === w.id ? 'bg-white/[0.14] text-white' : 'hover:bg-white/[0.08] text-white/60'}`}
            title={w.title}
          >
            {w.title}
            <div className={`absolute -bottom-0.5 left-1/2 -translate-x-1/2 rounded-full transition-all ${activeWindowId === w.id ? 'w-4 h-[3px] bg-violet-400' : 'w-1.5 h-[3px] bg-white/40'}`} />
          </button>
        ))}
      </div>

      {/* Right: System Tray */}
      <div className="flex shrink-0 items-center gap-2 justify-end md:w-60">
        <button
          type="button"
          disabled={locking}
          onClick={() => {
            setLocking(true);
            void fetch('/api/os/2fa/lock', { method: 'POST' })
              .finally(() => {
                setLocking(false);
                window.location.reload();
              });
          }}
          className="h-7 px-2 rounded flex items-center gap-1 transition-colors border border-transparent text-white/55 hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
          title="Заблокировать ОС (потребуется 2FA)"
          aria-label="Заблокировать ОС"
        >
          <Lock className="w-3.5 h-3.5" />
          <span className="hidden lg:inline text-[10px] font-medium">2FA</span>
        </button>
        <button
          onClick={onToggleCopilot ?? (() => handleDockClick(DOCK_APPS[0]))}
          className={`h-7 px-2 rounded flex items-center gap-1 transition-colors border ${copilotOpen ? 'bg-violet-500/20 border-violet-500/30 text-violet-300' : 'hover:bg-white/[0.08] border-transparent text-white/50'}`}
          title="Журнал агента"
          aria-label="Открыть журнал агента"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="text-[10px] font-medium uppercase tracking-wider">AI</span>
        </button>
        <TaskbarClock />
      </div>
    </div>
  );
}
