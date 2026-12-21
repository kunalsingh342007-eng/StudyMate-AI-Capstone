import React from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Calendar,
  Sparkles,
  HelpCircle,
  BarChart3,
  FileText,
  X,
  GraduationCap,
  LogOut,
  LogIn,
  Timer,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  onCloseMobile?: () => void;
  onOpenAuthModal?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onCloseMobile, onOpenAuthModal }) => {
  const { userProfile, currentUser, logout } = useAuth();

  const displayName = currentUser?.displayName || userProfile.name || 'Student';
  const displayEmail = currentUser?.email || userProfile.email || 'Local Workspace';
  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'ST';

  const navItems = [
    { path: '/dashboard', label: 'Studio Home', icon: LayoutDashboard },
    { path: '/focus', label: 'Focus Timer', icon: Timer },
    { path: '/planner', label: 'Study Planner', icon: Calendar },
    { path: '/explain', label: 'AI Explainer', icon: Sparkles },
    { path: '/quiz', label: 'Practice Quiz', icon: HelpCircle },
    { path: '/progress', label: 'Progress & Mastery', icon: BarChart3 },
    { path: '/notes', label: 'Study Notes', icon: FileText },
  ];

  return (
    <aside
      className="w-64 sm:w-72 h-full flex flex-col bg-[#0A1628] text-slate-200 border-r border-white/10 select-none shrink-0"
      aria-label="Application Sidebar"
    >
      {/* Brand Header */}
      <div className="p-5 sm:p-6 border-b border-white/10 flex items-center justify-between">
        <Link
          to="/dashboard"
          onClick={onCloseMobile}
          className="flex items-center gap-3 group focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded-lg"
        >
          <div className="w-10 h-10 rounded-xl bg-teal-600/20 border border-teal-400/30 flex items-center justify-center text-teal-300 shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base sm:text-lg font-bold text-white tracking-tight">StudyMate</span>
              <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wider bg-teal-500/15 text-teal-300 border border-teal-400/25 rounded">
                AI
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">Personal Learning Studio</p>
          </div>
        </Link>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-lg bg-white/10 text-slate-300 hover:text-white lg:hidden cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Navigation List */}
      <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto">
        <div className="px-3 pb-2.5 text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-slate-500">
          Workspace
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={onCloseMobile}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-3 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-500/15 text-teal-200 border border-teal-400/25 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-white/6 border border-transparent'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-3.5 border-t border-white/10">
        <div className="p-2.5 rounded-xl bg-[#0F1D32] border border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-lg bg-teal-600/25 border border-teal-400/30 text-teal-200 font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="truncate">
              <p className="text-xs font-semibold text-white truncate">
                {displayName}
              </p>
              <p className="text-[10px] text-slate-400 truncate">{displayEmail}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              if (currentUser) {
                await logout();
              } else if (onOpenAuthModal) {
                onOpenAuthModal();
              }
            }}
            title={currentUser ? 'Sign Out' : 'Sign In'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            aria-label={currentUser ? 'Sign Out' : 'Sign In'}
          >
            {currentUser ? <LogOut className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </aside>
  );
};
