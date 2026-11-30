import type { ComponentType, JSX, SVGProps } from 'react'
import type { DriveStatus } from '@shared/types'
import type { View } from '../types'
import reiPortrait from '../assets/rei-portrait.png'
import evaStrip from '../assets/eva-strip.png'
import {
  DownloadsIcon,
  GoogleDriveIcon,
  LibraryIcon,
  SlidersIcon,
  StoreIcon
} from './Icons'

interface SidebarProps {
  activeView: View
  gameCount: number
  drive: DriveStatus
  version: string
  onNavigate: (view: View) => void
  onOpenSettings: () => void
}

const NAV_ITEMS: Array<{
  id: View
  label: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}> = [
  { id: 'library', label: 'Library', icon: LibraryIcon },
  { id: 'store', label: 'Store', icon: StoreIcon },
  { id: 'downloads', label: 'Downloads', icon: DownloadsIcon }
]

function driveLabel(drive: DriveStatus): { label: string; dotClass: string; tone: string } {
  if (drive.connected) {
    return {
      label: 'Connected',
      dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]',
      tone: 'text-emerald-300/90'
    }
  }
  if (drive.configured) {
    return {
      label: 'Not connected',
      dotClass: 'bg-amber-400',
      tone: 'text-amber-300/85'
    }
  }
  return {
    label: 'Not set up',
    dotClass: 'bg-ayanami-accent/50',
    tone: 'text-ayanami-accent/70'
  }
}

export function Sidebar({
  activeView,
  gameCount,
  drive,
  version,
  onNavigate,
  onOpenSettings
}: SidebarProps): JSX.Element {
  const status = driveLabel(drive)

  return (
    <aside className="sidebar-bg relative z-20 flex h-full w-[216px] shrink-0 flex-col overflow-hidden border-r border-ayanami-line/45">
      {/* Portrait + wordmark */}
      <div className="relative h-[259px] shrink-0 overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[146px] bg-[#052659]/35" />
        <img
          src={reiPortrait}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="absolute inset-x-0 top-0 h-[207px] w-full select-none object-cover opacity-60"
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[207px] bg-gradient-to-b from-transparent via-[#021024]/20 to-[#021024]" />
        <p className="brand-wordmark absolute left-[20px] top-[150px] text-[53px] leading-[57px]">
          AYANAMI
        </p>
        <img
          src={evaStrip}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="absolute left-1/2 top-[205px] h-[52px] w-[421px] max-w-none -translate-x-1/2 select-none object-cover opacity-35"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-b from-transparent to-[#021024]" />
      </div>

      <nav className="px-3 pt-5">
        <div className="space-y-[10px]">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative flex h-11 w-full items-center gap-3 rounded-[5px] px-3 text-left text-[14px] font-medium transition-colors ${
                  isActive
                    ? 'bg-ayanami-card-2 text-ayanami-highlight'
                    : 'text-ayanami-accent hover:bg-white/[0.035] hover:text-ayanami-soft'
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-ayanami-highlight" />
                )}
                <Icon
                  className={`h-5 w-5 shrink-0 transition-colors ${
                    isActive
                      ? 'text-ayanami-highlight'
                      : 'text-ayanami-accent group-hover:text-ayanami-soft'
                  }`}
                  strokeWidth={1.7}
                />
                <span className="flex-1">{item.label}</span>
                {item.id === 'library' && gameCount > 0 && (
                  <span
                    className={`text-[12px] tabular-nums ${
                      isActive ? 'text-ayanami-highlight' : 'text-ayanami-accent/80'
                    }`}
                  >
                    {gameCount}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </nav>

      <div className="mx-4 mt-5 h-px bg-ayanami-line/45" />

      <div className="mt-auto px-3 pb-3">
        <button
          type="button"
          onClick={onOpenSettings}
          className="group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-white/[0.03]"
          title="Google Drive connection status"
        >
          <GoogleDriveIcon className="h-5 w-5 shrink-0 text-ayanami-accent" strokeWidth={1.7} />
          <span className="min-w-0">
            <span className="block text-[12px] font-medium text-ayanami-highlight">
              Google Drive
            </span>
            <span className={`mt-0.5 flex items-center gap-1.5 text-[10px] ${status.tone}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${status.dotClass}`} />
              {status.label}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="group flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] font-medium text-ayanami-accent transition hover:bg-white/[0.035] hover:text-ayanami-highlight"
        >
          <SlidersIcon
            className="h-5 w-5 shrink-0 text-ayanami-accent transition group-hover:text-ayanami-highlight"
            strokeWidth={1.7}
          />
          <span>Settings</span>
        </button>

        <p className="px-3 pb-1 pt-2 text-[9px] font-medium uppercase tracking-[0.16em] text-ayanami-accent/45">
          Ayanami {version ? `/ v${version}` : ''}
        </p>
      </div>
    </aside>
  )
}
