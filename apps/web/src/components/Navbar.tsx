'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Shield, LogOut, CreditCard, Users } from 'lucide-react';
import type { UserRole } from '@cluelyclo/shared';
import { setStoredToken } from '@/lib/api';

interface NavbarProps {
  userEmail?: string;
  userRole?: UserRole;
}

export function Navbar({ userEmail, userRole }: NavbarProps) {
  const router = useRouter();

  function handleLogout() {
    setStoredToken(null);
    router.push('/login');
  }

  return (
    <header
      style={{
        borderBottom: '1px solid var(--border)',
        background: 'rgba(17, 24, 39, 0.9)',
      }}
    >
      <div
        className="container"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 14,
          paddingBottom: 14,
        }}
      >
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700 }}>
          <Shield size={20} color="#34d399" />
          <span>CluelyClo Benchmark Dashboard</span>
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {userRole === 'admin' && (
            <Link href="/admin" className="btn">
              <Users size={14} />
              Admin
            </Link>
          )}
          <Link href="/billing" className="btn">
            <CreditCard size={14} />
            Paystack Billing
          </Link>
          {userEmail && (
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>{userEmail}</span>
          )}
          <button type="button" className="btn" onClick={handleLogout}>
            <LogOut size={14} />
            Sign Out
          </button>
        </div>
      </div>
    </header>
  );
}
