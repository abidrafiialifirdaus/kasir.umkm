import React, { useEffect, useMemo, useState } from 'react';
import { AppImage } from '../components/AppImage';
import { LEGACY_CIRENG_OWNER_EMAIL, usePos } from '../context/PosContext';
import {
  AccountRole,
  AccountStatus,
  EmployeeInviteRecord,
  OwnerInviteRecord,
} from '../types/pos';

type ListFilter = 'ALL' | 'OWNER' | 'EMPLOYEE' | AccountStatus;
type TeamMemberRecord = OwnerInviteRecord | EmployeeInviteRecord;

const SHIFT_PRESETS = [
  { name: 'Shift Pagi', hours: '07:00 - 15:00' },
  { name: 'Shift Siang', hours: '11:00 - 19:00' },
  { name: 'Shift Malam', hours: '15:00 - 22:00' },
];

function formatRegDate(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function getStatusBadge(status: AccountStatus): {
  label: string;
  classes: string;
} {
  switch (status) {
    case 'ACTIVE':
      return {
        label: 'ACTIVE',
        classes: 'bg-tertiary-fixed text-on-tertiary-fixed',
      };
    case 'INACTIVE':
      return {
        label: 'INACTIVE',
        classes: 'bg-surface-container-highest text-on-surface-variant',
      };
  }
}

export const EmployeeManagementScreen: React.FC = () => {
  const {
    firebaseUser,
    isOwnerAccount,
    activeBusinessId,
    settings,
    employees,
    owners,
    employeesLoading,
    employeeSyncError,
    addEmployeeError,
    accountActionLoading,
    addEmployeeInvite,
    addOwnerInvite,
    refreshEmployees,
    updateEmployeeStatus,
    updateEmployeeShift,
    deleteEmployeeInvite,
    updateOwnerStatus,
    showToast,
  } = usePos();

  const myEmail = (firebaseUser?.email || '').trim().toLowerCase();
  const [searchQuery, setSearchQuery] = useState('');
  const [listFilter, setListFilter] = useState<ListFilter>('ALL');
  const [detailMember, setDetailMember] = useState<TeamMemberRecord | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeInviteRecord | null>(null);
  const [deletingEmployee, setDeletingEmployee] = useState(false);

  // Add Member Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<AccountRole>('EMPLOYEE');
  const [newNama, setNewNama] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newShiftName, setNewShiftName] = useState(settings.shiftName || 'Shift Pagi');
  const [newShiftHours, setNewShiftHours] = useState(settings.shiftHours || '07:00 - 15:00');

  // Detail modal shift editor state
  const [editShiftName, setEditShiftName] = useState('');
  const [editShiftHours, setEditShiftHours] = useState('');
  const [savingShift, setSavingShift] = useState(false);

  useEffect(() => {
    if (isOwnerAccount) {
      void refreshEmployees();
    }
  }, [isOwnerAccount, refreshEmployees]);

  useEffect(() => {
    if (detailMember && detailMember.role === 'EMPLOYEE') {
      setEditShiftName(detailMember.shiftName || settings.shiftName || 'Shift Pagi');
      setEditShiftHours(detailMember.shiftHours || settings.shiftHours || '07:00 - 15:00');
    }
  }, [detailMember, settings.shiftName, settings.shiftHours]);

  const allMembers = useMemo<TeamMemberRecord[]>(() => {
    return [...owners, ...employees];
  }, [owners, employees]);

  const activeOwnerGmails = useMemo(() => {
    const set = new Set<string>();
    owners
      .filter((o) => o.status === 'ACTIVE')
      .forEach((o) => set.add(o.emailKey));
    if (myEmail) set.add(myEmail);
    return Array.from(set);
  }, [owners, myEmail]);

  const counts = useMemo(() => {
    return {
      ALL: allMembers.length,
      OWNER: owners.length,
      EMPLOYEE: employees.length,
      ACTIVE: allMembers.filter((m) => m.status === 'ACTIVE').length,
      INACTIVE: allMembers.filter((m) => m.status === 'INACTIVE').length,
    };
  }, [allMembers, owners.length, employees.length]);

  const filteredList = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return allMembers.filter((u) => {
      if (listFilter === 'OWNER' && u.role !== 'OWNER') return false;
      if (listFilter === 'EMPLOYEE' && u.role !== 'EMPLOYEE') return false;
      if (
        (listFilter === 'ACTIVE' || listFilter === 'INACTIVE') &&
        u.status !== listFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        u.nama.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.businessId.toLowerCase().includes(q) ||
        (u.role === 'EMPLOYEE' && (u.shiftName || '').toLowerCase().includes(q))
      );
    });
  }, [allMembers, listFilter, searchQuery]);

  if (!isOwnerAccount) {
    return (
      <div className="w-full px-4 py-8 text-center">
        <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-xs space-y-2">
          <span className="material-symbols-outlined text-4xl text-error">lock</span>
          <h1 className="text-base font-bold text-on-surface">Akses Ditolak</h1>
          <p className="text-xs text-on-surface-variant">
            Halaman Manajemen Tim &amp; Karyawan hanya dapat diakses oleh Owner.
          </p>
        </div>
      </div>
    );
  }

  const canModifyStatus = (member: TeamMemberRecord): boolean => {
    if (member.role === 'EMPLOYEE') return true;
    const isPrimary =
      Boolean((member as OwnerInviteRecord).isPrimary) ||
      member.emailKey === LEGACY_CIRENG_OWNER_EMAIL;
    if (isPrimary) return false;
    if (member.emailKey === myEmail) return false;
    return true;
  };

  const handleStatusChange = async (
    member: TeamMemberRecord,
    nextStatus: AccountStatus
  ) => {
    setBusyKey(`${member.role}:${member.emailKey}`);
    try {
      if (member.role === 'OWNER') {
        await updateOwnerStatus(member.emailKey, nextStatus);
      } else {
        await updateEmployeeStatus(member.emailKey, nextStatus);
      }
      if (
        detailMember?.emailKey === member.emailKey &&
        detailMember?.role === member.role
      ) {
        setDetailMember((prev) => (prev ? { ...prev, status: nextStatus } : null));
      }
    } finally {
      setBusyKey(null);
    }
  };

  const openAddModal = () => {
    setInviteRole('EMPLOYEE');
    setNewNama('');
    setNewEmail('');
    setNewShiftName(settings.shiftName || 'Shift Pagi');
    setNewShiftHours(settings.shiftHours || '07:00 - 15:00');
    setAddModalOpen(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok =
      inviteRole === 'OWNER'
        ? await addOwnerInvite({ nama: newNama, email: newEmail })
        : await addEmployeeInvite({
            nama: newNama,
            email: newEmail,
            shiftName: newShiftName,
            shiftHours: newShiftHours,
          });
    if (ok) {
      setNewNama('');
      setNewEmail('');
      setNewShiftName(settings.shiftName || 'Shift Pagi');
      setNewShiftHours(settings.shiftHours || '07:00 - 15:00');
      setInviteRole('EMPLOYEE');
      setAddModalOpen(false);
    }
  };

  const handleConfirmDeleteEmployee = async () => {
    if (!deleteTarget) return;
    setDeletingEmployee(true);
    try {
      const ok = await deleteEmployeeInvite(deleteTarget.emailKey);
      if (ok) {
        if (
          detailMember?.role === 'EMPLOYEE' &&
          detailMember.emailKey === deleteTarget.emailKey
        ) {
          setDetailMember(null);
        }
        setDeleteTarget(null);
      }
    } finally {
      setDeletingEmployee(false);
    }
  };

  const handleSaveEmployeeShift = async () => {
    if (!detailMember || detailMember.role !== 'EMPLOYEE') return;
    setSavingShift(true);
    try {
      const ok = await updateEmployeeShift(
        detailMember.emailKey,
        editShiftName,
        editShiftHours
      );
      if (ok) {
        setDetailMember((prev) =>
          prev && prev.role === 'EMPLOYEE'
            ? {
                ...prev,
                shiftName: editShiftName.trim(),
                shiftHours: editShiftHours.trim(),
              }
            : prev
        );
      }
    } finally {
      setSavingShift(false);
    }
  };

  const handleCopyEmail = async (email: string) => {
    try {
      await navigator.clipboard.writeText(email);
      showToast(`Gmail outlet "${email}" disalin.`, 'success');
    } catch {
      showToast(`Gmail outlet: ${email}`, 'info');
    }
  };

  return (
    <div className="w-full px-4 py-4 space-y-4 pb-8">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-bold text-on-surface">Manajemen Tim &amp; Owner</h1>
          <p className="text-xs text-on-surface-variant">
            Kelola Owner tambahan &amp; Gmail karyawan untuk akses kasir {settings.storeName}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={employeesLoading}
            onClick={() => {
              void refreshEmployees();
            }}
            title="Sinkronkan ulang dari Firestore"
            className="w-9 h-9 rounded-xl bg-surface-container-lowest text-on-surface-variant hover:text-primary flex items-center justify-center shadow-xs disabled:opacity-50"
          >
            <span
              className={`material-symbols-outlined text-[18px] ${
                employeesLoading ? 'animate-spin' : ''
              }`}
            >
              refresh
            </span>
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="h-9 px-3 rounded-xl bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-1.5 shadow-xs hover:bg-primary-container transition-colors"
          >
            <span className="material-symbols-outlined text-[17px]">person_add</span>
            <span>Tambah Akun</span>
          </button>
        </div>
      </div>

      {/* Info Gmail Outlet untuk Login Karyawan */}
      <div className="bg-tertiary-fixed/35 rounded-2xl p-3.5 space-y-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-tertiary">
            storefront
          </span>
          <span className="text-xs font-bold text-on-surface">
            Gmail Outlet untuk Login Karyawan
          </span>
        </div>
        <p className="text-[11px] text-on-surface-variant leading-relaxed">
          Karyawan dapat login dengan memasukkan salah satu Gmail Owner aktif di bawah ini pada halaman login:
        </p>
        <div className="flex flex-wrap gap-1.5">
          {activeOwnerGmails.map((email) => (
            <button
              key={email}
              type="button"
              onClick={() => {
                void handleCopyEmail(email);
              }}
              title="Salin Gmail Outlet"
              className="px-2.5 py-1 rounded-lg bg-surface-container-lowest text-on-surface text-[11px] font-semibold inline-flex items-center gap-1.5 shadow-2xs hover:bg-surface-container-low transition-colors"
            >
              <span className="truncate max-w-[230px]">{email}</span>
              <span className="material-symbols-outlined text-[13px] text-on-surface-variant">
                content_copy
              </span>
            </button>
          ))}
        </div>
      </div>

      {employeeSyncError && (
        <div className="bg-error-container/60 text-on-error-container rounded-2xl p-3.5 text-xs flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] text-error shrink-0">
              error
            </span>
            <span className="leading-relaxed">{employeeSyncError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void refreshEmployees();
            }}
            className="px-2.5 py-1 rounded-lg bg-error text-on-error font-bold shrink-0"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-surface-container-lowest rounded-xl p-3 shadow-xs text-center tabular-nums">
          <div className="text-lg font-extrabold text-primary">{counts.OWNER}</div>
          <div className="text-[11px] font-semibold text-on-surface-variant">Owner</div>
        </div>
        <div className="bg-surface-container-lowest rounded-xl p-3 shadow-xs text-center tabular-nums">
          <div className="text-lg font-extrabold text-tertiary">{counts.EMPLOYEE}</div>
          <div className="text-[11px] font-semibold text-on-surface-variant">Karyawan</div>
        </div>
        <div className="bg-surface-container-lowest rounded-xl p-3 shadow-xs text-center tabular-nums">
          <div className="text-lg font-extrabold text-on-surface-variant">
            {counts.ACTIVE}
          </div>
          <div className="text-[11px] font-semibold text-on-surface-variant">Aktif</div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="space-y-2.5">
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-[20px]">
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama atau alamat Gmail..."
            className="w-full h-11 pl-10 pr-4 bg-surface-container-lowest rounded-xl text-sm shadow-xs outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {(
            [
              { id: 'ALL' as ListFilter, label: `Semua (${counts.ALL})` },
              { id: 'OWNER' as ListFilter, label: `Owner (${counts.OWNER})` },
              { id: 'EMPLOYEE' as ListFilter, label: `Karyawan (${counts.EMPLOYEE})` },
              { id: 'ACTIVE' as ListFilter, label: `Aktif (${counts.ACTIVE})` },
              { id: 'INACTIVE' as ListFilter, label: `Nonaktif (${counts.INACTIVE})` },
            ]
          ).map((tab) => {
            const active = listFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setListFilter(tab.id)}
                className={`px-3.5 h-8 rounded-full text-xs font-semibold shrink-0 whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Member List */}
      {filteredList.length === 0 ? (
        <div className="bg-surface-container-lowest rounded-2xl p-8 text-center shadow-xs space-y-2">
          <span className="material-symbols-outlined text-4xl text-on-surface-variant/50">
            group
          </span>
          <p className="text-sm font-bold text-on-surface">Belum ada akun terdaftar</p>
          <p className="text-xs text-on-surface-variant">
            Tekan tombol <strong>Tambah Akun</strong> untuk mendaftarkan Owner tambahan atau alamat Gmail karyawan Anda.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredList.map((member) => {
            const badge = getStatusBadge(member.status);
            const rowKey = `${member.role}:${member.emailKey}`;
            const isBusy = busyKey === rowKey;
            const isOwnerRow = member.role === 'OWNER';
            const isPrimary =
              isOwnerRow &&
              (Boolean((member as OwnerInviteRecord).isPrimary) ||
                member.emailKey === LEGACY_CIRENG_OWNER_EMAIL);
            const isSelfRow = member.emailKey === myEmail;
            const editable = canModifyStatus(member);

            return (
              <div
                key={rowKey}
                className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full overflow-hidden bg-surface-container-low shrink-0">
                      <AppImage
                        src={member.photoUrl || ''}
                        alt={member.nama}
                        className="w-full h-full object-cover"
                        fallbackIcon={isOwnerRow ? 'shield_person' : 'person'}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h2 className="text-sm font-bold text-on-surface truncate">
                          {member.nama}
                        </h2>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            isOwnerRow
                              ? 'bg-primary-fixed text-on-primary-fixed'
                              : 'bg-surface-container text-on-surface-variant'
                          }`}
                        >
                          {member.role}
                        </span>
                        {isPrimary && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-secondary-fixed text-on-secondary-fixed">
                            Utama
                          </span>
                        )}
                        {isSelfRow && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-surface-container-high text-on-surface-variant">
                            Anda
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-on-surface-variant truncate">{member.email}</p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${badge.classes}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="bg-surface-container-low/70 rounded-xl p-2.5 space-y-2 text-[11px]">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="min-w-0">
                      <span className="text-on-surface-variant block">Status Login</span>
                      <span className="font-semibold text-on-surface truncate block">
                        {member.linkedUid ? 'Terhubung Google' : 'Menunggu Login'}
                      </span>
                    </div>
                    <div className="min-w-0 text-right">
                      <span className="text-on-surface-variant block">Ditambahkan</span>
                      <span className="font-semibold text-on-surface tabular-nums truncate block">
                        {formatRegDate(member.createdAt)}
                      </span>
                    </div>
                  </div>
                  {!isOwnerRow && (
                    <div className="pt-1.5 border-t border-outline-variant/25 flex items-center justify-between gap-2">
                      <span className="text-on-surface-variant inline-flex items-center gap-1 shrink-0">
                        <span className="material-symbols-outlined text-[14px]">schedule</span>
                        <span>Shift Kerja</span>
                      </span>
                      <span className="font-semibold text-on-surface truncate">
                        {member.shiftName || settings.shiftName || 'Shift Pagi'} ·{' '}
                        {member.shiftHours || settings.shiftHours || '07:00 - 15:00'}
                      </span>
                    </div>
                  )}
                </div>

                {/* Action Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDetailMember(member)}
                    className="h-9 px-3 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">visibility</span>
                    <span>Detail</span>
                  </button>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {!editable ? (
                      <span className="text-[11px] font-semibold text-on-surface-variant px-2">
                        {isPrimary ? 'Owner Utama' : 'Akun Aktif Anda'}
                      </span>
                    ) : member.status === 'ACTIVE' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          void handleStatusChange(member, 'INACTIVE');
                        }}
                        className="h-9 px-3.5 rounded-lg bg-error-container text-on-error-container hover:bg-error hover:text-on-error text-xs font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[16px]">person_off</span>
                        <span>Nonaktifkan</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          void handleStatusChange(member, 'ACTIVE');
                        }}
                        className="h-9 px-3.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-xs font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[16px]">check_circle</span>
                        <span>Aktifkan</span>
                      </button>
                    )}
                    {!isOwnerRow && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(member)}
                        title="Hapus akun karyawan resign"
                        className="h-9 px-3 rounded-lg bg-surface-container text-error hover:bg-error hover:text-on-error text-xs font-bold inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[16px]">delete</span>
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah Owner / Karyawan */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-on-surface">
                  {inviteRole === 'OWNER' ? 'Tambah Owner Tambahan' : 'Tambah Karyawan'}
                </h3>
                <p className="text-xs text-on-surface-variant">
                  {inviteRole === 'OWNER'
                    ? `Beri akses Co-Owner penuh untuk outlet ${settings.storeName}`
                    : `Daftarkan Gmail karyawan untuk akses kasir ${settings.storeName}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-3">
              {/* Role Selector */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-container-low">
                <button
                  type="button"
                  onClick={() => setInviteRole('EMPLOYEE')}
                  className={`h-9 rounded-lg text-xs font-bold transition-all ${
                    inviteRole === 'EMPLOYEE'
                      ? 'bg-surface-container-lowest text-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Karyawan (Kasir)
                </button>
                <button
                  type="button"
                  onClick={() => setInviteRole('OWNER')}
                  className={`h-9 rounded-lg text-xs font-bold transition-all ${
                    inviteRole === 'OWNER'
                      ? 'bg-surface-container-lowest text-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Owner Tambahan
                </button>
              </div>

              <div>
                <label
                  htmlFor="invite-nama"
                  className="text-xs font-semibold text-on-surface block mb-1"
                >
                  {inviteRole === 'OWNER' ? 'Nama Lengkap Owner' : 'Nama Lengkap Karyawan'}{' '}
                  <span className="text-error">*</span>
                </label>
                <input
                  id="invite-nama"
                  type="text"
                  required
                  maxLength={100}
                  value={newNama}
                  onChange={(e) => setNewNama(e.target.value)}
                  placeholder={
                    inviteRole === 'OWNER'
                      ? 'Contoh: Ahmad Fauzi'
                      : 'Contoh: Siti Rahmawati'
                  }
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label
                  htmlFor="invite-email"
                  className="text-xs font-semibold text-on-surface block mb-1"
                >
                  {inviteRole === 'OWNER' ? 'Alamat Gmail Owner' : 'Alamat Gmail Karyawan'}{' '}
                  <span className="text-error">*</span>
                </label>
                <input
                  id="invite-email"
                  type="email"
                  required
                  maxLength={160}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="contoh@gmail.com"
                  className="w-full h-11 px-3.5 rounded-xl bg-surface-container-low text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              {inviteRole === 'EMPLOYEE' && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-on-surface block">
                    Shift Kerja Karyawan <span className="text-error">*</span>
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SHIFT_PRESETS.map((preset) => {
                      const active =
                        newShiftName === preset.name && newShiftHours === preset.hours;
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => {
                            setNewShiftName(preset.name);
                            setNewShiftHours(preset.hours);
                          }}
                          className={`py-2 px-1.5 rounded-xl text-[11px] font-bold transition-all text-center ${
                            active
                              ? 'bg-primary text-on-primary shadow-xs'
                              : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                          }`}
                        >
                          <div className="truncate">{preset.name}</div>
                          <div className="text-[9px] font-medium opacity-80 truncate">
                            {preset.hours}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="invite-shift-name"
                        className="text-[11px] font-semibold text-on-surface-variant block mb-1"
                      >
                        Nama Shift
                      </label>
                      <input
                        id="invite-shift-name"
                        type="text"
                        required
                        maxLength={60}
                        value={newShiftName}
                        onChange={(e) => setNewShiftName(e.target.value)}
                        placeholder="Shift Pagi"
                        className="w-full h-10 px-3 rounded-xl bg-surface-container-low text-xs outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="invite-shift-hours"
                        className="text-[11px] font-semibold text-on-surface-variant block mb-1"
                      >
                        Jam Shift
                      </label>
                      <input
                        id="invite-shift-hours"
                        type="text"
                        required
                        maxLength={60}
                        value={newShiftHours}
                        onChange={(e) => setNewShiftHours(e.target.value)}
                        placeholder="07:00 - 15:00"
                        className="w-full h-10 px-3 rounded-xl bg-surface-container-low text-xs outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="p-3 rounded-xl bg-surface-container-low/80 text-[11px] text-on-surface-variant space-y-1">
                <div className="flex justify-between gap-2">
                  <span>UMKM (businessId)</span>
                  <span className="font-mono font-bold text-on-surface truncate max-w-[200px]">
                    {activeBusinessId || '-'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Role &amp; Status Awal</span>
                  <span className="font-bold text-tertiary">{inviteRole} · ACTIVE</span>
                </div>
                {inviteRole === 'EMPLOYEE' && (
                  <div className="flex justify-between gap-2">
                    <span>Shift Kerja</span>
                    <span className="font-semibold text-on-surface truncate max-w-[200px]">
                      {newShiftName || '-'} ({newShiftHours || '-'})
                    </span>
                  </div>
                )}
                {inviteRole === 'OWNER' && (
                  <p className="pt-1 text-[10px] leading-relaxed text-on-surface-variant">
                    Owner tambahan dapat mengelola produk, karyawan, laporan, serta menerima login karyawan melalui Gmail Owner ini.
                  </p>
                )}
              </div>

              {addEmployeeError && (
                <div className="p-3 rounded-xl bg-error-container/60 text-on-error-container text-xs flex items-start gap-2">
                  <span className="material-symbols-outlined text-[16px] text-error shrink-0 mt-0.5">
                    error
                  </span>
                  <span className="leading-relaxed">{addEmployeeError}</span>
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="flex-1 h-11 rounded-xl bg-surface-container text-on-surface text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={accountActionLoading}
                  className="flex-1 h-11 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container disabled:opacity-60"
                >
                  {accountActionLoading
                    ? 'Menyimpan...'
                    : inviteRole === 'OWNER'
                      ? 'Simpan Owner'
                      : 'Simpan Karyawan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailMember && (
        <div
          className="fixed inset-0 z-50 bg-inverse-surface/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailMember(null)}
        >
          <div
            className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-on-surface">
                Detail Akun {detailMember.role === 'OWNER' ? 'Owner' : 'Karyawan'}
              </h3>
              <button
                type="button"
                onClick={() => setDetailMember(null)}
                className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-2xl bg-surface-container-low">
              <div className="w-12 h-12 rounded-full overflow-hidden shrink-0">
                <AppImage
                  src={detailMember.photoUrl || ''}
                  alt={detailMember.nama}
                  className="w-full h-full object-cover"
                  fallbackIcon={detailMember.role === 'OWNER' ? 'shield_person' : 'person'}
                />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-on-surface truncate">
                  {detailMember.nama}
                </div>
                <div className="text-xs text-on-surface-variant truncate">
                  {detailMember.email}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs bg-surface-container-low/60 rounded-2xl p-3.5">
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">UMKM (businessId)</span>
                <span className="font-mono font-bold text-on-surface">
                  {detailMember.businessId}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">Role</span>
                <span className="font-bold text-on-surface">
                  {detailMember.role}
                  {detailMember.role === 'OWNER' &&
                  ((detailMember as OwnerInviteRecord).isPrimary ||
                    detailMember.emailKey === LEGACY_CIRENG_OWNER_EMAIL)
                    ? ' (Utama)'
                    : ''}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">Status Akun</span>
                <span className="font-bold text-primary">{detailMember.status}</span>
              </div>
              {detailMember.role === 'EMPLOYEE' && (
                <div className="flex justify-between gap-2">
                  <span className="text-on-surface-variant">Shift Kerja</span>
                  <span className="font-semibold text-on-surface">
                    {detailMember.shiftName || settings.shiftName || 'Shift Pagi'} (
                    {detailMember.shiftHours || settings.shiftHours || '07:00 - 15:00'})
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">Tanggal Ditambahkan</span>
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatRegDate(detailMember.createdAt)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">Login Terakhir</span>
                <span className="font-semibold text-on-surface tabular-nums">
                  {formatRegDate(detailMember.lastLoginAt)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-on-surface-variant">UID Google</span>
                <span className="font-mono text-[11px] text-on-surface-variant truncate max-w-[200px]">
                  {detailMember.linkedUid || 'Belum login'}
                </span>
              </div>
            </div>

            {detailMember.role === 'EMPLOYEE' && (
              <div className="bg-surface-container-low/60 rounded-2xl p-3.5 space-y-2.5">
                <span className="text-xs font-bold text-on-surface block">
                  Atur Shift Kerja Karyawan
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {SHIFT_PRESETS.map((preset) => {
                    const active =
                      editShiftName === preset.name && editShiftHours === preset.hours;
                    return (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => {
                          setEditShiftName(preset.name);
                          setEditShiftHours(preset.hours);
                        }}
                        className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition-all text-center ${
                          active
                            ? 'bg-primary text-on-primary shadow-xs'
                            : 'bg-surface-container-lowest text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        {preset.name}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={editShiftName}
                    onChange={(e) => setEditShiftName(e.target.value)}
                    placeholder="Nama Shift"
                    className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                  <input
                    type="text"
                    maxLength={60}
                    value={editShiftHours}
                    onChange={(e) => setEditShiftHours(e.target.value)}
                    placeholder="07:00 - 15:00"
                    className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest text-xs outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <button
                  type="button"
                  disabled={savingShift}
                  onClick={() => {
                    void handleSaveEmployeeShift();
                  }}
                  className="w-full h-9 rounded-xl bg-surface-container-high hover:bg-primary hover:text-on-primary text-on-surface text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {savingShift ? 'Menyimpan Shift...' : 'Simpan Perubahan Shift'}
                </button>
              </div>
            )}

            <p className="text-[11px] text-on-surface-variant leading-relaxed">
              Catatan: Menonaktifkan atau menghapus akun karyawan akan mencabut akses login secara real-time tanpa menghapus riwayat transaksi yang pernah dicatat.
            </p>

            {canModifyStatus(detailMember) && (
              <div className="flex gap-2">
                {detailMember.status === 'ACTIVE' ? (
                  <button
                    type="button"
                    disabled={busyKey === `${detailMember.role}:${detailMember.emailKey}`}
                    onClick={() => {
                      void handleStatusChange(detailMember, 'INACTIVE');
                    }}
                    className="flex-1 h-11 rounded-xl bg-error-container text-on-error-container text-xs font-bold"
                  >
                    Nonaktifkan Akun
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyKey === `${detailMember.role}:${detailMember.emailKey}`}
                    onClick={() => {
                      void handleStatusChange(detailMember, 'ACTIVE');
                    }}
                    className="flex-1 h-11 rounded-xl bg-primary text-on-primary text-xs font-bold"
                  >
                    Aktifkan Kembali
                  </button>
                )}
                {detailMember.role === 'EMPLOYEE' && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(detailMember)}
                    className="h-11 px-4 rounded-xl bg-error text-on-error text-xs font-bold inline-flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                    <span>Hapus Akun</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Akun Karyawan */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] bg-inverse-surface/55 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!deletingEmployee) setDeleteTarget(null);
          }}
        >
          <div
            className="w-full max-w-sm bg-surface-container-lowest rounded-3xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-error-container text-error flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">person_remove</span>
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-on-surface">
                  Hapus Akun Karyawan?
                </h3>
                <p className="text-xs text-on-surface-variant truncate">
                  {deleteTarget.nama} · {deleteTarget.email}
                </p>
              </div>
            </div>

            <p className="text-xs text-on-surface-variant leading-relaxed">
              Akun karyawan akan dihapus dari daftar Manajemen Tim sehingga tidak menumpuk saat resign dan akses login dicabut seketika. Seluruh riwayat transaksi penjualan sebelumnya tetap aman tersimpan.
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={deletingEmployee}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 h-11 rounded-xl bg-surface-container text-on-surface text-xs font-semibold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingEmployee}
                onClick={() => {
                  void handleConfirmDeleteEmployee();
                }}
                className="flex-1 h-11 rounded-xl bg-error text-on-error text-xs font-bold disabled:opacity-50"
              >
                {deletingEmployee ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
