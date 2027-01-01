import { Link, useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface NavbarProps {
  backTo?: string;
  backLabel?: string;
}

export function Navbar({ backTo, backLabel }: NavbarProps) {
  const { profile, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
        <Link
          to={profile ? '/dashboard' : '/'}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          AlgoRoom
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {backTo && backLabel && (
            <Link
              to={backTo}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {backLabel}
            </Link>
          )}
          {profile && (
            <Link
              to="/dashboard"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Classrooms
            </Link>
          )}
          {profile && (
            <span className="text-slate-400 whitespace-nowrap shrink-0 text-xs font-normal">
              {profile.name} · {profile.role === 'teacher' ? 'Teacher' : 'Student'}
            </span>
          )}
        </nav>

        <div className="flex items-center shrink-0">
          {profile ? (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          ) : (
            <Link
              to="/signup"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Create account
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
