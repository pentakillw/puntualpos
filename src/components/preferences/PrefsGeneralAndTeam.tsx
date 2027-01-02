import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  DollarSign,
  Edit3,
  Globe,
  HelpCircle,
  MoreHorizontal,
  Package,
  Plus,
  Rocket,
  Search,
  Trash2,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../../data/authStore';
import { useBusiness } from '../../data/businessStore';
import { uploadPublicAsset } from '../../lib/supabaseStorage';
import {
  ALL_PERMISSION_IDS,
  PERMISSION_TREE,
  collectGroupPermissionIds,
  usePreferences,
  type BranchLocation,
  type PermissionItemDef,
  type PermissionModuleId,
  type UserAccount,
  type WarehouseLocation,
} from '../../data/preferencesStore';

export interface PrefSectionProps {
  onNotify: (msg: string) => void;
  onNavigateTab?: (tabId: string, payload?: { editBranchId?: string }) => void;
  initialEditBranchId?: string;
}

/* ================================================================== */
/* 1. GENERAL (Mi Tienda)                                             */
/* ================================================================== */

export function GeneralPrefsView({ onNotify }: PrefSectionProps) {
  const { organizationId } = useAuth();
  const { general, updateGeneral } = usePreferences();
  const [name, setName] = useState(general.businessName);
  const [email, setEmail] = useState(general.email);
  const [phone, setPhone] = useState(general.phone);
  const [showBrand, setShowBrand] = useState(general.showPuntualBrand);
  const fileRef = useRef<HTMLInputElement>(null);

  // Sincronizar campos del formulario cuando Supabase termina de hidratar o llega un cambio Realtime
  useEffect(() => {
    setName(general.businessName);
    setEmail(general.email);
    setPhone(general.phone);
    setShowBrand(general.showPuntualBrand);
  }, [general.businessName, general.email, general.phone, general.showPuntualBrand]);

  const dirty =
    name !== general.businessName ||
    email !== general.email ||
    phone !== general.phone ||
    showBrand !== general.showPuntualBrand;

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await uploadPublicAsset(organizationId, 'logos', file);
    if (!res.ok || !res.url) {
      onNotify(res.error || 'No se pudo subir el logo.');
      return;
    }
    updateGeneral({ logoUrl: res.url });
    onNotify('Logo de tu negocio actualizado.');
  };

  const handleSave = () => {
    const cleanName = name.trim() || 'Mi Tienda Principal';
    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();
    const diff: Partial<typeof general> = {};
    if (cleanName !== general.businessName) diff.businessName = cleanName;
    if (cleanEmail !== general.email) diff.email = cleanEmail;
    if (cleanPhone !== general.phone) diff.phone = cleanPhone;
    if (showBrand !== general.showPuntualBrand) diff.showPuntualBrand = showBrand;
    if (Object.keys(diff).length === 0) return;
    updateGeneral(diff);
    onNotify('Preferencias generales guardadas y aplicadas al sistema.');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Mi Tienda</h2>
          <p className="text-xs text-carbon-500 mt-0.5">
            Información principal de tu empresa que aparece en tickets, facturas y barra lateral.
          </p>
        </div>
        {dirty && (
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer transition"
          >
            Guardar cambios
          </button>
        )}
      </div>

      {/* Logo */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Logo</h3>
        </div>
        <div className="p-5">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
          <div className="rounded-xl border border-dashed border-carbon-200 bg-canvas/60 p-6 flex flex-col items-center justify-center gap-3">
            {general.logoUrl ? (
              <img
                src={general.logoUrl}
                alt="Logo del negocio"
                className="h-20 w-20 rounded-2xl object-cover ring-1 ring-carbon-200 shadow-sm bg-white"
              />
            ) : (
              <div className="h-20 w-20 rounded-full bg-gradient-to-br from-emerald-400 via-teal-500 to-sky-500 flex items-center justify-center text-white shadow-md">
                <Globe className="h-10 w-10 opacity-90" />
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" /> {general.logoUrl ? 'Cambiar logo' : 'Subir logo'}
              </button>
              {general.logoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    updateGeneral({ logoUrl: undefined });
                    onNotify('Logo restaurado al predeterminado.');
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  Quitar
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Datos de contacto */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Datos de contacto</h3>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre de tu negocio</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mi tienda"
              className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm text-carbon-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Email de tu negocio</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Ingresa un email"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm text-carbon-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Teléfono de tu negocio</label>
              <div className="flex rounded-xl border border-carbon-200 overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500/30 focus-within:border-emerald-500">
                <span className="inline-flex items-center gap-1.5 px-3 bg-carbon-50 border-r border-carbon-200 text-xs font-semibold text-carbon-600">
                  🇲🇽 +52
                </span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ingresa un teléfono"
                  className="flex-1 px-3 py-2.5 text-sm text-carbon-900 focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Apariencia / Marca Blanca */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Apariencia</h3>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-carbon-700">
              <span>Marca de PuntualPOS</span>
              <span title="Controla si el logotipo de PuntualPOS aparece en el pie de tickets y portal de clientes.">
                <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
              </span>
            </div>
            <select
              value={showBrand ? 'visible' : 'oculta'}
              onChange={(e) => setShowBrand(e.target.value === 'visible')}
              className="w-full sm:w-56 rounded-xl border border-carbon-200 bg-white px-3 py-2 text-xs font-medium text-carbon-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="visible">Visible</option>
              <option value="oculta">Oculta (Marca Blanca)</option>
            </select>
          </div>

          <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-carbon-700">
              Quitar el logo y la marca de PuntualPOS de tus tickets y portal de clientes tiene un costo extra de{' '}
              <strong className="font-semibold">$110 MXN/mes (IVA incluido)</strong> con el complemento de{' '}
              <strong className="font-semibold">Marca Blanca</strong>.
            </p>
            <Link
              to="/precios"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shrink-0 transition"
            >
              <Rocket className="h-3.5 w-3.5" /> Ver Planes
            </Link>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer transition"
        >
          Guardar cambios
        </button>
      </div>
    </div>
  );
}

/* ================================================================== */
/* 2. USUARIOS                                                        */
/* ================================================================== */

export function UsersPrefsView({ onNotify }: PrefSectionProps) {
  const { users, branches, registers, addUser, updateUser, deleteUser } = usePreferences();
  const [subView, setSubView] = useState<'list' | 'form'>('list');
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'administrador' | 'limitado'>('administrador');
  const [permissions, setPermissions] = useState<PermissionModuleId[]>([...ALL_PERMISSION_IDS]);
  const [assignedBranches, setAssignedBranches] = useState<string[]>([]); // [] = Todas las Sucursales
  const [assignedRegisters, setAssignedRegisters] = useState<string[]>([]); // [] = Todas las Cajas
  const [isSeller, setIsSeller] = useState(false);

  const [branchesDropdownOpen, setBranchesDropdownOpen] = useState(false);
  const [registersDropdownOpen, setRegistersDropdownOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    ventas: true,
    cotizaciones: true,
    productos: true,
  });

  const openCreate = () => {
    setEditingUser(null);
    setFirstName('');
    setLastName('');
    setPhone('');
    setEmail('');
    setPassword('');
    setRole('administrador');
    setPermissions([...ALL_PERMISSION_IDS]);
    setAssignedBranches([]);
    setAssignedRegisters([]);
    setIsSeller(false);
    setBranchesDropdownOpen(false);
    setRegistersDropdownOpen(false);
    setSubView('form');
  };

  const openEdit = (u: UserAccount) => {
    setEditingUser(u);
    setFirstName(u.firstName);
    setLastName(u.lastName);
    setPhone(u.phone.replace(/^\+52\s*/, ''));
    setEmail(u.email);
    setPassword('');
    setRole(u.role === 'limitado' ? 'limitado' : 'administrador');
    setPermissions(u.permissions.length > 0 ? u.permissions : [...ALL_PERMISSION_IDS]);
    setAssignedBranches(u.assignedBranches ?? []);
    setAssignedRegisters(u.assignedRegisters ?? []);
    setIsSeller(u.isSeller);
    setBranchesDropdownOpen(false);
    setRegistersDropdownOpen(false);
    setSubView('form');
  };

  const allSelected = ALL_PERMISSION_IDS.every((id) => permissions.includes(id));

  const toggleAllPermissions = () => {
    setPermissions(allSelected ? [] : [...ALL_PERMISSION_IDS]);
  };

  const toggleGroupPermissions = (groupIds: string[]) => {
    const groupAllChecked = groupIds.every((id) => permissions.includes(id));
    if (groupAllChecked) {
      setPermissions((prev) => prev.filter((id) => !groupIds.includes(id)));
    } else {
      setPermissions((prev) => Array.from(new Set([...prev, ...groupIds])));
    }
  };

  const toggleItemPermission = (item: PermissionItemDef) => {
    const childIds = item.children?.map((c) => c.id) ?? [];
    const isChecked = permissions.includes(item.id);
    if (isChecked) {
      setPermissions((prev) => prev.filter((id) => id !== item.id && !childIds.includes(id)));
    } else {
      setPermissions((prev) => Array.from(new Set([...prev, item.id])));
    }
  };

  const toggleChildPermission = (parentId: string, childId: string) => {
    const isChecked = permissions.includes(childId);
    if (isChecked) {
      setPermissions((prev) => prev.filter((id) => id !== childId));
    } else {
      setPermissions((prev) => Array.from(new Set([...prev, parentId, childId])));
    }
  };

  const toggleBranchAccess = (branchName: string) => {
    if (assignedBranches.length === 0) {
      // Estaba en "Todas": al desmarcar una, quedan todas menos esa
      setAssignedBranches(branches.map((b) => b.name).filter((n) => n !== branchName));
      return;
    }
    const next = assignedBranches.includes(branchName)
      ? assignedBranches.filter((b) => b !== branchName)
      : [...assignedBranches, branchName];
    setAssignedBranches(next.length === branches.length ? [] : next);
  };

  const toggleRegisterAccess = (regId: string) => {
    if (assignedRegisters.length === 0) {
      setAssignedRegisters(registers.map((r) => r.id).filter((id) => id !== regId));
      return;
    }
    const next = assignedRegisters.includes(regId)
      ? assignedRegisters.filter((id) => id !== regId)
      : [...assignedRegisters, regId];
    setAssignedRegisters(next.length === registers.length ? [] : next);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !email.trim()) return;
    const finalPerms = role === 'administrador' ? [...ALL_PERMISSION_IDS] : permissions;
    if (editingUser) {
      updateUser(editingUser.id, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim() ? `+52 ${phone.trim()}` : '',
        email: email.trim(),
        role: editingUser.role === 'propietario' ? 'propietario' : role,
        permissions: finalPerms,
        assignedBranches: role === 'administrador' ? [] : assignedBranches,
        assignedRegisters: role === 'administrador' ? [] : assignedRegisters,
        isSeller,
      });
      onNotify(`Usuario "${firstName.trim()}" actualizado.`);
    } else {
      addUser({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim() ? `+52 ${phone.trim()}` : '',
        email: email.trim(),
        role,
        permissions: finalPerms,
        isSeller,
        assignedBranches: role === 'administrador' ? [] : assignedBranches,
        assignedRegisters: role === 'administrador' ? [] : assignedRegisters,
      });
      onNotify(`Usuario "${firstName.trim()}" agregado.${isSeller ? ' También fue habilitado como Vendedor.' : ''}`);
    }
    setSubView('list');
  };

  if (subView === 'form') {
    return (
      <form onSubmit={handleSave} className="space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h2 className="font-display text-xl font-bold text-carbon-950">
              {editingUser ? 'Editar Usuario' : 'Añadir Usuario'}
            </h2>
            <p className="text-xs text-carbon-500">
              Ingresa los datos del nuevo usuario incluyendo su email y una contraseña para ingresar al sistema.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Datos del usuario</h3>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre</label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Ingresar nombre"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Apellido</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Ingresar apellido"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Teléfono</label>
              <div className="flex rounded-xl border border-carbon-200 overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500/30 focus-within:border-emerald-500">
                <span className="inline-flex items-center gap-1.5 px-3 bg-carbon-50 border-r border-carbon-200 text-xs font-semibold text-carbon-600">
                  🇲🇽 +52
                </span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ingresar teléfono"
                  className="flex-1 px-3 py-2.5 text-sm focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Ingresar email del nuevo usuario"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Contraseña</label>
                <input
                  type="password"
                  required={!editingUser}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editingUser ? 'Dejar vacío para mantener' : 'Crear una contraseña'}
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Permisos */}
        {editingUser?.role !== 'propietario' && (
          <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-carbon-100">
              <h3 className="text-xs font-bold text-carbon-900">Permisos</h3>
            </div>
            <div className="divide-y divide-carbon-100">
              <label className="flex items-start gap-3 p-5 cursor-pointer hover:bg-carbon-50/50">
                <input
                  type="radio"
                  name="userRole"
                  checked={role === 'administrador'}
                  onChange={() => setRole('administrador')}
                  className="mt-1 accent-emerald-600"
                />
                <div>
                  <p className="text-sm font-semibold text-carbon-900">Permisos de administrador</p>
                  <p className="text-xs text-carbon-500">Acceso completo</p>
                </div>
              </label>

              <div className="p-5">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="radio"
                    name="userRole"
                    checked={role === 'limitado'}
                    onChange={() => setRole('limitado')}
                    className="mt-1 accent-emerald-600"
                  />
                  <div>
                    <p className="text-sm font-semibold text-carbon-900">Permisos limitados</p>
                    <p className="text-xs text-carbon-500">
                      Elige las funcionalidades a las que tendrá acceso el usuario
                    </p>
                  </div>
                </label>

                {role === 'limitado' && (
                  <div className="mt-5 pt-4 border-t border-carbon-100 space-y-5">
                    {/* Acceso a Sucursales */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 relative">
                      <span className="text-xs font-semibold text-carbon-800">Acceso a Sucursales</span>
                      <div className="relative w-full sm:w-64">
                        <button
                          type="button"
                          onClick={() => {
                            setBranchesDropdownOpen((o) => !o);
                            setRegistersDropdownOpen(false);
                          }}
                          className="w-full flex items-center justify-between rounded-xl border border-carbon-200 bg-white px-3.5 py-2 text-xs font-medium text-carbon-800 cursor-pointer"
                        >
                          <span className="truncate">
                            {assignedBranches.length === 0
                              ? 'Todas las Sucursales'
                              : `${assignedBranches.length} sucursal${assignedBranches.length === 1 ? '' : 'es'}`}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-carbon-400 shrink-0" />
                        </button>
                        {branchesDropdownOpen && (
                          <div className="absolute right-0 mt-1.5 w-full rounded-xl bg-white border border-carbon-200 shadow-xl py-1.5 z-30 max-h-56 overflow-y-auto">
                            <label className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-carbon-900 hover:bg-carbon-50 cursor-pointer border-b border-carbon-100">
                              <input
                                type="checkbox"
                                checked={assignedBranches.length === 0}
                                onChange={() => setAssignedBranches([])}
                                className="accent-emerald-600 rounded"
                              />
                              <span>Todas las Sucursales</span>
                            </label>
                            {branches.map((b) => {
                              const checked =
                                assignedBranches.length === 0 || assignedBranches.includes(b.name);
                              return (
                                <label
                                  key={b.id}
                                  className="flex items-center gap-2.5 px-3.5 py-1.5 text-xs text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleBranchAccess(b.name)}
                                    className="accent-emerald-600 rounded"
                                  />
                                  <span className="truncate">{b.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Acceso a Cajas (agrupado por sucursal) */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 relative">
                      <span className="text-xs font-semibold text-carbon-800">Acceso a Cajas</span>
                      <div className="relative w-full sm:w-64">
                        <button
                          type="button"
                          onClick={() => {
                            setRegistersDropdownOpen((o) => !o);
                            setBranchesDropdownOpen(false);
                          }}
                          className="w-full flex items-center justify-between rounded-xl border border-carbon-200 bg-white px-3.5 py-2 text-xs font-medium text-carbon-800 cursor-pointer"
                        >
                          <span className="truncate">
                            {assignedRegisters.length === 0
                              ? 'Todas las Cajas'
                              : `${assignedRegisters.length} caja${assignedRegisters.length === 1 ? '' : 's'}`}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 text-carbon-400 shrink-0" />
                        </button>
                        {registersDropdownOpen && (
                          <div className="absolute right-0 mt-1.5 w-full rounded-xl bg-white border border-carbon-200 shadow-xl py-1.5 z-30 max-h-64 overflow-y-auto">
                            <label className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-carbon-900 hover:bg-carbon-50 cursor-pointer border-b border-carbon-100">
                              <input
                                type="checkbox"
                                checked={assignedRegisters.length === 0}
                                onChange={() => setAssignedRegisters([])}
                                className="accent-emerald-600 rounded"
                              />
                              <span>Todas las Cajas</span>
                            </label>
                            {branches.map((b) => {
                              const bRegs = registers.filter((r) => r.branchName === b.name);
                              if (bRegs.length === 0) return null;
                              return (
                                <div key={b.id} className="py-1">
                                  <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-carbon-400">
                                    {b.name}
                                  </p>
                                  {bRegs.map((r) => {
                                    const checked =
                                      assignedRegisters.length === 0 || assignedRegisters.includes(r.id);
                                    return (
                                      <label
                                        key={r.id}
                                        className="flex items-center gap-2.5 px-4 py-1.5 text-xs text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => toggleRegisterAccess(r.id)}
                                          className="accent-emerald-600 rounded"
                                        />
                                        <span className="truncate">{r.name}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Árbol completo de 16 grupos de Permisos */}
                    <div className="space-y-3 pt-2 border-t border-carbon-100">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-carbon-900">Permisos</p>
                        <span className="text-[11px] font-mono text-carbon-400">
                          {permissions.length}/{ALL_PERMISSION_IDS.length} seleccionados
                        </span>
                      </div>

                      <div className="rounded-xl border border-carbon-200/80 divide-y divide-carbon-100 overflow-hidden">
                        {/* Seleccionar todos */}
                        <label className="flex items-center gap-2.5 px-4 py-3 bg-carbon-50/60 text-xs font-bold text-carbon-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={toggleAllPermissions}
                            className="accent-sky-600 rounded"
                          />
                          <span>Seleccionar todos los permisos</span>
                        </label>

                        {/* 16 Grupos */}
                        {PERMISSION_TREE.map((group) => {
                          const groupIds = collectGroupPermissionIds(group);
                          const checkedCount = groupIds.filter((id) => permissions.includes(id)).length;
                          const allGroupChecked = checkedCount === groupIds.length;
                          const isOpen = Boolean(expandedGroups[group.id]);

                          return (
                            <div key={group.id} className="bg-white">
                              <div className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-carbon-50/50">
                                <label className="flex items-center gap-2.5 text-xs font-bold text-carbon-900 cursor-pointer flex-1">
                                  <input
                                    type="checkbox"
                                    checked={allGroupChecked}
                                    onChange={() => toggleGroupPermissions(groupIds)}
                                    className="accent-sky-600 rounded"
                                  />
                                  <span>{group.label}</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                                  }
                                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-carbon-400 hover:text-carbon-700 px-1.5 py-0.5 rounded cursor-pointer"
                                >
                                  <span>
                                    {checkedCount}/{groupIds.length}
                                  </span>
                                  <ChevronDown
                                    className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                                  />
                                </button>
                              </div>

                              {isOpen && (
                                <div className="px-6 pb-4 pt-1 space-y-3 bg-carbon-50/20">
                                  {group.subgroups.map((sg, sgIdx) => (
                                    <div key={sg.title || sgIdx} className="space-y-2">
                                      {sg.title && (
                                        <p className="text-[11px] font-semibold text-carbon-400 pt-1">
                                          {sg.title}
                                        </p>
                                      )}
                                      <div className="space-y-2">
                                        {sg.items.map((item) => {
                                          const checked = permissions.includes(item.id);
                                          return (
                                            <div key={item.id} className="space-y-1.5">
                                              <label className="flex items-center gap-2.5 text-xs text-carbon-700 cursor-pointer">
                                                <input
                                                  type="checkbox"
                                                  checked={checked}
                                                  onChange={() => toggleItemPermission(item)}
                                                  className="accent-sky-600 rounded"
                                                />
                                                <span>{item.label}</span>
                                                {item.tooltip && (
                                                  <span title={item.tooltip}>
                                                    <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
                                                  </span>
                                                )}
                                              </label>

                                              {item.children && item.children.length > 0 && (
                                                <div className="pl-6 space-y-1.5">
                                                  {item.children.map((ch) => (
                                                    <label
                                                      key={ch.id}
                                                      className="flex items-center gap-2.5 text-xs text-carbon-600 cursor-pointer"
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        checked={permissions.includes(ch.id)}
                                                        onChange={() => toggleChildPermission(item.id, ch.id)}
                                                        className="accent-sky-600 rounded"
                                                      />
                                                      <span>{ch.label}</span>
                                                      {ch.tooltip && (
                                                        <span title={ch.tooltip}>
                                                          <HelpCircle className="h-3.5 w-3.5 text-carbon-400" />
                                                        </span>
                                                      )}
                                                    </label>
                                                  ))}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Atributos */}
        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Atributos</h3>
          </div>
          <label className="flex items-start gap-3 p-5 cursor-pointer hover:bg-carbon-50/50">
            <input
              type="checkbox"
              checked={isSeller}
              onChange={(e) => setIsSeller(e.target.checked)}
              className="mt-1 accent-emerald-600 rounded"
            />
            <div>
              <p className="text-sm font-semibold text-carbon-900">Es Vendedor</p>
              <p className="text-xs text-carbon-500">
                Permite asignar a este usuario como vendedor para atribuir comisiones.
              </p>
            </div>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className="px-4 py-2.5 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!firstName.trim() || !email.trim()}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            Guardar
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Usuarios</h2>
          <p className="text-xs text-carbon-500 mt-0.5">Administra quién puede iniciar sesión en tu negocio.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer transition"
        >
          <Plus className="h-3.5 w-3.5" /> Añadir Usuario
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-carbon-50/80 border-b border-carbon-100 text-carbon-500 font-semibold">
            <tr>
              <th className="px-5 py-3">Nombre</th>
              <th className="px-5 py-3">Permisos</th>
              <th className="px-5 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-carbon-100">
            {users.map((u) => {
              const initials = `${u.firstName[0] || ''}${u.lastName[0] || ''}`.toUpperCase() || 'U';
              return (
                <tr key={u.id} className="hover:bg-carbon-50/60">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="h-8 w-8 rounded-full bg-carbon-100 text-carbon-700 font-bold text-[11px] flex items-center justify-center">
                        {initials}
                      </span>
                      <div>
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          {u.firstName} {u.lastName}
                        </button>
                        <p className="text-[11px] text-carbon-400">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-full bg-carbon-100 text-carbon-700 font-semibold text-[11px] capitalize">
                        {u.role === 'limitado'
                          ? `Limitado (${u.permissions.length}/${ALL_PERMISSION_IDS.length})`
                          : u.role}
                      </span>
                      {u.isSeller && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                          Vendedor
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
                        title="Editar"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {u.role !== 'propietario' && (
                        <button
                          type="button"
                          onClick={() => {
                            deleteUser(u.id);
                            onNotify(`Usuario "${u.firstName}" eliminado.`);
                          }}
                          className="p-1.5 rounded-lg text-carbon-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Eliminar"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ================================================================== */
/* 3. VENDEDORES                                                      */
/* ================================================================== */

export function SellersPrefsView({ onNotify, onNavigateTab }: PrefSectionProps) {
  const {
    allSellers,
    standaloneSellers,
    users,
    allBranchNames,
    updateUser,
    addStandaloneSeller,
    updateStandaloneSeller,
    deleteStandaloneSeller,
  } = usePreferences();

  const [modalStep, setModalStep] = useState<'none' | 'choose' | 'pick_user' | 'new_seller'>('none');
  const [editingSellerId, setEditingSellerId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [sellerFirst, setSellerFirst] = useState('');
  const [sellerLast, setSellerLast] = useState('');
  const [sellerBranches, setSellerBranches] = useState<string[]>([]); // vacío = Todas las Sucursales
  const [sellerCommission, setSellerCommission] = useState('0');
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const nonSellerUsers = users.filter((u) => {
    if (u.isSeller) return false;
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return `${u.firstName} ${u.lastName} ${u.email} ${u.phone}`.toLowerCase().includes(q);
  });

  const openNewSellerForm = () => {
    setEditingSellerId(null);
    setSellerFirst('');
    setSellerLast('');
    setSellerBranches([]);
    setSellerCommission('0');
    setModalStep('new_seller');
  };

  const openEditStandalone = (id: string) => {
    const found = standaloneSellers.find((s) => s.id === id);
    if (!found) return;
    setEditingSellerId(found.id);
    setSellerFirst(found.firstName);
    setSellerLast(found.lastName);
    setSellerBranches(found.assignedBranches ?? []);
    setSellerCommission(String(found.commissionPercent ?? 0));
    setModalStep('new_seller');
  };

  const handleCreateStandalone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellerFirst.trim()) return;
    const pct = Math.max(0, Math.min(100, Number(sellerCommission) || 0));
    if (editingSellerId) {
      updateStandaloneSeller(editingSellerId, {
        firstName: sellerFirst.trim(),
        lastName: sellerLast.trim(),
        assignedBranches: sellerBranches,
        commissionPercent: pct,
      });
      onNotify(`Vendedor "${sellerFirst.trim()}" actualizado.`);
    } else {
      addStandaloneSeller({
        firstName: sellerFirst.trim(),
        lastName: sellerLast.trim(),
        assignedBranches: sellerBranches,
        commissionPercent: pct,
      });
      onNotify(`Vendedor "${sellerFirst.trim()}" creado y disponible en Punto de Venta.`);
    }
    setEditingSellerId(null);
    setSellerFirst('');
    setSellerLast('');
    setSellerBranches([]);
    setSellerCommission('0');
    setModalStep('none');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Vendedores</h2>
          <p className="text-xs text-carbon-500 mt-0.5 max-w-xl">
            Usa vendedores para asignar a ventas y calcular comisiones. Puedes usar usuarios o agregar vendedores sin
            acceso a PuntualPOS.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalStep('choose')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" /> Nuevo Vendedor
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-visible">
        <div className="px-5 py-3 border-b border-carbon-100 text-xs font-bold text-carbon-600">Vendedor</div>
        <div className="divide-y divide-carbon-100">
          {allSellers.map((s) => (
            <div key={s.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-carbon-50/50">
              <div className="flex items-center gap-3">
                <span className="h-8 w-8 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <User className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-carbon-900">{s.name}</p>
                  <p className="text-[11px] text-carbon-400">
                    {s.source === 'user' ? 'Usuario del sistema' : 'Sin acceso a PuntualPOS'} ·{' '}
                    {s.assignedBranches.length === 0 ? 'Todas las sucursales' : s.assignedBranches.join(', ')}
                    {(s.commissionPercent ?? 0) > 0 ? ` · Comisión ${s.commissionPercent}%` : ''}
                  </p>
                </div>
              </div>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpenId(menuOpenId === s.id ? null : s.id)}
                  className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {menuOpenId === s.id && (
                  <div className="absolute right-0 mt-1 w-44 rounded-xl bg-white border border-carbon-200 shadow-lg py-1 z-20">
                    {s.source === 'standalone' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpenId(null);
                          openEditStandalone(s.id);
                        }}
                        className="w-full text-left px-3 py-2 text-xs font-semibold text-carbon-700 hover:bg-carbon-50 cursor-pointer"
                      >
                        Editar vendedor
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpenId(null);
                        if (s.source === 'user') {
                          updateUser(s.id, { isSeller: false });
                          onNotify(`"${s.name}" ya no es vendedor.`);
                        } else {
                          deleteStandaloneSeller(s.id);
                          onNotify(`Vendedor "${s.name}" eliminado.`);
                        }
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      Quitar vendedor
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setModalStep('choose')}
          className="w-full px-5 py-3 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50/60 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Vendedor
        </button>
      </div>

      {/* Modal 1: ¿Cómo quieres agregar un vendedor? */}
      {modalStep === 'choose' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">¿Cómo quieres agregar un vendedor?</h3>
              <button
                type="button"
                onClick={() => setModalStep('none')}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setModalStep('pick_user')}
                className="rounded-2xl border border-carbon-200 hover:border-emerald-500 hover:bg-emerald-50/30 p-6 text-center transition cursor-pointer flex flex-col items-center gap-3"
              >
                <span className="h-12 w-12 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center">
                  <User className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-carbon-900">Elegir un Usuario Existente</p>
                  <p className="text-xs text-carbon-500 mt-1">
                    Asigna a uno de tus usuarios existentes como vendedor.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={openNewSellerForm}
                className="rounded-2xl border border-carbon-200 hover:border-emerald-500 hover:bg-emerald-50/30 p-6 text-center transition cursor-pointer flex flex-col items-center gap-3"
              >
                <span className="h-12 w-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Plus className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-bold text-carbon-900">Crear un Vendedor Nuevo</p>
                  <p className="text-xs text-carbon-500 mt-1">
                    Podrás asignarlo a tus ventas sin que tenga acceso a PuntualPOS.
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Elegir Usuario como Vendedor */}
      {modalStep === 'pick_user' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">Elegir Usuario como Vendedor</h3>
              <button
                type="button"
                onClick={() => setModalStep('none')}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="relative">
                <Search className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Buscar por nombre, teléfono o email"
                  className="w-full rounded-xl border border-carbon-200 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setModalStep('none');
                  onNavigateTab?.('usuarios');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" /> + Nuevo Usuario
              </button>

              <div className="divide-y divide-carbon-100 border-t border-carbon-100 max-h-60 overflow-y-auto">
                {nonSellerUsers.length === 0 ? (
                  <p className="py-6 text-center text-xs text-carbon-400">
                    Todos tus usuarios ya están asignados como vendedores.
                  </p>
                ) : (
                  nonSellerUsers.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        updateUser(u.id, { isSeller: true });
                        onNotify(`${u.firstName} ${u.lastName} agregado como vendedor.`);
                        setModalStep('none');
                      }}
                      className="w-full py-3 px-2 flex items-center gap-3 hover:bg-carbon-50 text-left cursor-pointer"
                    >
                      <span className="h-8 w-8 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center">
                        <User className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-xs font-bold text-carbon-900">
                          {u.firstName} {u.lastName}
                        </p>
                        <p className="text-[11px] text-carbon-400">{u.email}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Nuevo Vendedor */}
      {modalStep === 'new_seller' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateStandalone}
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">
                {editingSellerId ? 'Editar Vendedor' : 'Nuevo Vendedor'}
              </h3>
              <button
                type="button"
                onClick={() => setModalStep('none')}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="rounded-xl bg-carbon-50 border border-carbon-100 p-3 flex items-center gap-3">
                <span className="h-8 w-8 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center">
                  <User className="h-4 w-4" />
                </span>
                <span className="text-xs font-bold text-carbon-800">
                  {sellerFirst.trim() ? `${sellerFirst} ${sellerLast}`.trim() : 'Nuevo Vendedor'}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre</label>
                <input
                  type="text"
                  required
                  value={sellerFirst}
                  onChange={(e) => setSellerFirst(e.target.value)}
                  placeholder="Ingresar Nombre"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Apellido</label>
                <input
                  type="text"
                  value={sellerLast}
                  onChange={(e) => setSellerLast(e.target.value)}
                  placeholder="Opcional"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Comisión sobre ventas (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={sellerCommission}
                  onChange={(e) => setSellerCommission(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">
                  Asignar a Sucursales <span className="font-normal text-carbon-400">(sin selección = Todas)</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  {allBranchNames.map((b) => {
                    const checked = sellerBranches.includes(b);
                    return (
                      <button
                        key={b}
                        type="button"
                        onClick={() =>
                          setSellerBranches((prev) =>
                            prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b]
                          )
                        }
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          checked
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-carbon-700 border-carbon-200 hover:border-emerald-400'
                        }`}
                      >
                        {b}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalStep('none')}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!sellerFirst.trim()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {editingSellerId ? 'Guardar cambios' : 'Crear'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

/* ================================================================== */
/* 4. SUCURSALES Y ALMACENES                                          */
/* ================================================================== */

export function BranchesPrefsView({ onNotify, initialEditBranchId }: PrefSectionProps) {
  const {
    branches,
    warehouses,
    priceListsPrefs,
    addBranch,
    updateBranch,
    deleteBranch,
    addWarehouse,
    updateWarehouse,
    deleteWarehouse,
  } = usePreferences();

  const initialBranch = initialEditBranchId ? branches.find((b) => b.id === initialEditBranchId) ?? null : null;
  const [subView, setSubView] = useState<'list' | 'branch_form' | 'warehouse_form'>(
    initialBranch ? 'branch_form' : 'list'
  );
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Branch form state
  const [editingBranch, setEditingBranch] = useState<BranchLocation | null>(initialBranch);
  const [bName, setBName] = useState(initialBranch?.name ?? '');
  const [bPriceList, setBPriceList] = useState(initialBranch?.defaultPriceList ?? 'Público');
  const [bStreet, setBStreet] = useState(initialBranch?.street ?? '');
  const [bExtNumber, setBExtNumber] = useState(initialBranch?.extNumber ?? '');
  const [bPostal, setBPostal] = useState(initialBranch?.postalCode ?? '');
  const [bCountry, setBCountry] = useState(initialBranch?.country ?? 'México');
  const [bEmail, setBEmail] = useState(initialBranch?.email ?? '');
  const [bPhone, setBPhone] = useState(initialBranch?.phone ?? '');

  // Warehouse form state
  const [editingWh, setEditingWh] = useState<WarehouseLocation | null>(null);
  const [wName, setWName] = useState('');
  const [wStreet, setWStreet] = useState('');
  const [wExtNumber, setWExtNumber] = useState('');
  const [wPostal, setWPostal] = useState('');
  const [wCountry, setWCountry] = useState('México');

  const openBranchForm = (branch: BranchLocation | null) => {
    setEditingBranch(branch);
    setBName(branch?.name ?? '');
    setBPriceList(branch?.defaultPriceList ?? 'Público');
    setBStreet(branch?.street ?? '');
    setBExtNumber(branch?.extNumber ?? '');
    setBPostal(branch?.postalCode ?? '');
    setBCountry(branch?.country ?? 'México');
    setBEmail(branch?.email ?? '');
    setBPhone(branch?.phone ?? '');
    setDropdownOpen(false);
    setSubView('branch_form');
  };

  const openWarehouseForm = (wh: WarehouseLocation | null) => {
    setEditingWh(wh);
    setWName(wh?.name ?? '');
    setWStreet(wh?.street ?? '');
    setWExtNumber(wh?.extNumber ?? '');
    setWPostal(wh?.postalCode ?? '');
    setWCountry(wh?.country ?? 'México');
    setDropdownOpen(false);
    setSubView('warehouse_form');
  };

  const saveBranch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bName.trim()) return;
    const payload = {
      name: bName.trim(),
      defaultPriceList: bPriceList,
      street: bStreet.trim(),
      extNumber: bExtNumber.trim(),
      postalCode: bPostal.trim(),
      country: bCountry,
      email: bEmail.trim(),
      phone: bPhone.trim(),
    };
    if (editingBranch) {
      updateBranch(editingBranch.id, payload);
      onNotify(`Sucursal "${payload.name}" actualizada (Lista predeterminada: ${payload.defaultPriceList}).`);
    } else {
      addBranch(payload);
      onNotify(`Sucursal "${payload.name}" creada con caja principal y numeración de ventas.`);
    }
    setSubView('list');
  };

  const saveWarehouse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wName.trim()) return;
    const payload = {
      name: wName.trim(),
      street: wStreet.trim(),
      extNumber: wExtNumber.trim(),
      postalCode: wPostal.trim(),
      country: wCountry,
    };
    if (editingWh) {
      updateWarehouse(editingWh.id, payload);
      onNotify(`Almacén "${payload.name}" actualizado.`);
    } else {
      addWarehouse(payload);
      onNotify(`Almacén "${payload.name}" creado.`);
    }
    setSubView('list');
  };

  if (subView === 'branch_form') {
    return (
      <form onSubmit={saveBranch} className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">
              {editingBranch ? 'Editar Sucursal' : 'Nueva Sucursal'}
            </h2>
          </div>
          {editingBranch && !editingBranch.isDefault && (
            <button
              type="button"
              onClick={async () => {
                const res = await deleteBranch(editingBranch.id);
                if (!res.ok) {
                  onNotify(`No se pudo eliminar "${editingBranch.name}": ${res.error || 'tiene registros asociados.'}`);
                  return;
                }
                onNotify(`Sucursal "${editingBranch.name}" eliminada de la base de datos.`);
                setSubView('list');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Eliminar
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Sucursal</h3>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre de la Sucursal*</label>
              <input
                type="text"
                required
                value={bName}
                onChange={(e) => setBName(e.target.value)}
                placeholder="Ingresa el nombre"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">
                Lista de Precios Predeterminada
              </label>
              <div className="relative">
                <DollarSign className="h-4 w-4 text-carbon-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={bPriceList}
                  onChange={(e) => setBPriceList(e.target.value)}
                  className="w-full rounded-xl border border-carbon-200 bg-white pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  {priceListsPrefs.lists.map((l) => (
                    <option key={l.id} value={l.name}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Dirección y Contacto</h3>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Calle</label>
              <input
                type="text"
                value={bStreet}
                onChange={(e) => setBStreet(e.target.value)}
                placeholder="Ingresar calle"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Número Exterior</label>
                <input
                  type="text"
                  value={bExtNumber}
                  onChange={(e) => setBExtNumber(e.target.value)}
                  placeholder="Ingresar número exterior"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Código postal</label>
                <input
                  type="text"
                  value={bPostal}
                  onChange={(e) => setBPostal(e.target.value)}
                  placeholder="Ingresar código postal"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">País</label>
              <select
                value={bCountry}
                onChange={(e) => setBCountry(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                <option value="México">México</option>
                <option value="Colombia">Colombia</option>
                <option value="Estados Unidos">Estados Unidos</option>
                <option value="Argentina">Argentina</option>
                <option value="Chile">Chile</option>
                <option value="Perú">Perú</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-carbon-100">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Email de la Sucursal</label>
                <input
                  type="email"
                  value={bEmail}
                  onChange={(e) => setBEmail(e.target.value)}
                  placeholder="Ingresa un email"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Teléfono de la Sucursal</label>
                <div className="flex rounded-xl border border-carbon-200 overflow-hidden">
                  <span className="inline-flex items-center px-3 bg-carbon-50 border-r border-carbon-200 text-xs font-semibold text-carbon-600">
                    🇲🇽 +52
                  </span>
                  <input
                    type="tel"
                    value={bPhone}
                    onChange={(e) => setBPhone(e.target.value)}
                    placeholder="Ingresa un teléfono"
                    className="flex-1 px-3 py-2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className="px-4 py-2.5 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!bName.trim()}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            {editingBranch ? 'Guardar cambios' : 'Crear Sucursal'}
          </button>
        </div>
      </form>
    );
  }

  if (subView === 'warehouse_form') {
    return (
      <form onSubmit={saveWarehouse} className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="h-9 w-9 rounded-xl border border-carbon-200 bg-white hover:bg-carbon-50 flex items-center justify-center text-carbon-600 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-display text-xl font-bold text-carbon-950">
              {editingWh ? 'Editar Almacén' : 'Nuevo Almacén'}
            </h2>
          </div>
          {editingWh && (
            <button
              type="button"
              onClick={async () => {
                const res = await deleteWarehouse(editingWh.id);
                if (!res.ok) {
                  onNotify(`No se pudo eliminar "${editingWh.name}": ${res.error || 'error en base de datos.'}`);
                  return;
                }
                onNotify(`Almacén "${editingWh.name}" eliminado de la base de datos.`);
                setSubView('list');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Eliminar
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Almacén</h3>
          </div>
          <div className="p-5">
            <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Nombre del Almacén*</label>
            <input
              type="text"
              required
              value={wName}
              onChange={(e) => setWName(e.target.value)}
              placeholder="Ingresa el nombre"
              className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-carbon-100">
            <h3 className="text-xs font-bold text-carbon-900">Dirección</h3>
          </div>
          <div className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Calle</label>
              <input
                type="text"
                value={wStreet}
                onChange={(e) => setWStreet(e.target.value)}
                placeholder="Ingresar calle"
                className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Número Exterior</label>
                <input
                  type="text"
                  value={wExtNumber}
                  onChange={(e) => setWExtNumber(e.target.value)}
                  placeholder="Ingresar número exterior"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Código postal</label>
                <input
                  type="text"
                  value={wPostal}
                  onChange={(e) => setWPostal(e.target.value)}
                  placeholder="Ingresar código postal"
                  className="w-full rounded-xl border border-carbon-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">País</label>
              <select
                value={wCountry}
                onChange={(e) => setWCountry(e.target.value)}
                className="w-full rounded-xl border border-carbon-200 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                <option value="México">México</option>
                <option value="Colombia">Colombia</option>
                <option value="Estados Unidos">Estados Unidos</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className="px-4 py-2.5 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!wName.trim()}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            {editingWh ? 'Guardar cambios' : 'Crear Almacén'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Sucursales y Almacenes</h2>
          <p className="text-xs text-carbon-500 mt-0.5">
            Configura tus puntos de venta y almacenes para controlar stock, precios y cajas.
          </p>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setDropdownOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Crear nueva <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {dropdownOpen && (
            <div className="absolute right-0 mt-1.5 w-64 rounded-2xl bg-white border border-carbon-200 shadow-xl py-1.5 z-30">
              <button
                type="button"
                onClick={() => openBranchForm(null)}
                className="w-full px-4 py-2.5 text-left hover:bg-carbon-50 flex items-start gap-3 cursor-pointer"
              >
                <Building2 className="h-4 w-4 text-carbon-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-carbon-900">Nueva Sucursal</p>
                  <p className="text-[11px] text-carbon-500">Vende y almacena productos</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => openWarehouseForm(null)}
                className="w-full px-4 py-2.5 text-left hover:bg-carbon-50 flex items-start gap-3 cursor-pointer"
              >
                <Package className="h-4 w-4 text-carbon-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-carbon-900">Nuevo Almacén</p>
                  <p className="text-[11px] text-carbon-500">Almacena y distribuye tus productos</p>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sucursales */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Sucursales</h3>
        </div>
        <div className="divide-y divide-carbon-100">
          {branches.map((b) => {
            const addr = [b.street, b.extNumber, b.postalCode].filter(Boolean).join(', ');
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => openBranchForm(b)}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-carbon-50/70 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-carbon-900">{b.name}</p>
                    <p className="text-[11px] text-carbon-500">
                      {addr || 'Sin dirección configurada'} · Lista: <strong className="text-carbon-700">{b.defaultPriceList}</strong>
                    </p>
                  </div>
                </div>
                {b.isDefault && (
                  <span className="px-2.5 py-0.5 rounded-full bg-carbon-100 text-carbon-600 text-[11px] font-semibold">
                    Por defecto
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => openBranchForm(null)}
          className="w-full px-5 py-3 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50/60 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Nueva Sucursal
        </button>
      </div>

      {/* Almacenes */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-carbon-100">
          <h3 className="text-xs font-bold text-carbon-900">Almacenes</h3>
        </div>
        {warehouses.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-carbon-400">Todavía no has creado almacenes</div>
        ) : (
          <div className="divide-y divide-carbon-100">
            {warehouses.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => openWarehouseForm(w)}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-carbon-50/70 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                    <Package className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-carbon-900">{w.name}</p>
                    <p className="text-[11px] text-carbon-500">
                      {[w.street, w.extNumber, w.postalCode].filter(Boolean).join(', ') || 'Sin dirección'}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => openWarehouseForm(null)}
          className="w-full px-5 py-3 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50/60 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Nuevo Almacén
        </button>
      </div>
    </div>
  );
}

/* ================================================================== */
/* 5. CAJAS REGISTRADORAS                                             */
/* ================================================================== */

export function RegistersPrefsView({ onNotify, onNavigateTab }: PrefSectionProps) {
  const { branches, registers, addCashRegister, updateCashRegister, deleteCashRegister } = usePreferences();
  const { moneyMovements, getActiveShift } = useBusiness();
  const [selectedBranch, setSelectedBranch] = useState(branches[0]?.name ?? 'Sucursal Principal');

  useEffect(() => {
    if (branches.length > 0 && !branches.some((b) => b.name === selectedBranch)) {
      setSelectedBranch(branches[0].name);
    }
  }, [branches, selectedBranch]);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [regName, setRegName] = useState('');

  const branchRegisters = registers.filter((r) => r.branchName === selectedBranch);

  const openCreate = () => {
    setEditingId(null);
    setRegName('');
    setModalOpen(true);
  };

  const openEdit = (id: string, currentName: string) => {
    setEditingId(id);
    setRegName(currentName);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim()) return;
    if (editingId) {
      updateCashRegister(editingId, regName.trim());
      onNotify(`Caja "${regName.trim()}" actualizada.`);
    } else {
      addCashRegister(selectedBranch, regName.trim());
      onNotify(`Caja "${regName.trim()}" agregada a ${selectedBranch}.`);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-carbon-950">Cajas Registradoras</h2>
          <p className="text-xs text-carbon-500 mt-0.5">
            Configura tus cajas para llevar un control del dinero que circula en cada caja.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Caja
        </button>
      </div>

      {/* Selector de sucursal */}
      <div className="relative inline-block">
        <button
          type="button"
          onClick={() => setBranchMenuOpen((o) => !o)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-carbon-200 hover:bg-carbon-50 text-xs font-semibold text-carbon-800 shadow-xs cursor-pointer"
        >
          <Building2 className="h-3.5 w-3.5 text-carbon-500" />
          <span>{selectedBranch}</span>
          <ChevronDown className="h-3.5 w-3.5 text-carbon-400" />
        </button>
        {branchMenuOpen && (
          <div className="absolute left-0 mt-1.5 w-56 rounded-xl bg-white border border-carbon-200 shadow-xl py-1 z-20">
            {branches.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setSelectedBranch(b.name);
                  setBranchMenuOpen(false);
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-carbon-700 hover:bg-carbon-50 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Building2 className="h-3.5 w-3.5 text-carbon-400" />
                  {b.name}
                </span>
                {selectedBranch === b.name && <Check className="h-3.5 w-3.5 text-emerald-600" />}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Lista de cajas */}
      <div className="rounded-2xl bg-white border border-carbon-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3 border-b border-carbon-100 text-xs font-bold text-carbon-600">Caja</div>
        <div className="divide-y divide-carbon-100">
          {branchRegisters.map((r) => {
            const hasOpenShift = Boolean(getActiveShift(r.branchName, r.name));
            const uncutMovCount = moneyMovements.filter(
              (m) => !m.cutId && m.branch === r.branchName && m.register === r.name
            ).length;
            return (
              <div key={r.id} className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-carbon-50/50">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-carbon-900">{r.name}</span>
                  {r.isDefault && <span className="text-xs text-carbon-400">(Por defecto)</span>}
                  {hasOpenShift && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                      Turno abierto
                    </span>
                  )}
                  {!hasOpenShift && uncutMovCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold">
                      {uncutMovCount} mov. sin cortar
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('impresoras')}
                      className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                      title="Configurar impresora, cajón y terminal vinculados a esta caja"
                    >
                      Hardware
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(r.id, r.name)}
                    className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
                  >
                    Editar
                  </button>
                  {!r.isDefault && (
                    <button
                      type="button"
                      onClick={() => {
                        if (hasOpenShift) {
                          onNotify(
                            `No se puede eliminar "${r.name}" porque tiene un turno abierto. Realiza el corte de caja primero.`
                          );
                          return;
                        }
                        if (uncutMovCount > 0) {
                          onNotify(
                            `No se puede eliminar "${r.name}" porque tiene ${uncutMovCount} movimiento(s) sin cortar. Cierra el corte primero.`
                          );
                          return;
                        }
                        if (!window.confirm(`¿Eliminar permanentemente la caja "${r.name}" de ${r.branchName}?`)) {
                          return;
                        }
                        deleteCashRegister(r.id);
                        onNotify(`Caja "${r.name}" eliminada.`);
                      }}
                      className="p-1 rounded-lg text-carbon-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Eliminar caja"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="w-full px-5 py-3 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50/60 border-t border-carbon-100 flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" /> Agregar Nueva
        </button>
      </div>

      {/* Modal Crear / Editar Caja */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-carbon-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-carbon-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-carbon-950">
                {editingId ? 'Editar Caja' : 'Crear Caja'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6">
              <label className="block text-xs font-semibold text-carbon-700 mb-1.5">Caja</label>
              <div className="flex rounded-xl border border-carbon-200 overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500/30 focus-within:border-emerald-500">
                <span className="px-3 py-2.5 bg-carbon-50 border-r border-carbon-200 text-xs font-semibold text-carbon-500">
                  Caja
                </span>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Ej: Mostrador"
                  className="flex-1 px-3 py-2.5 text-sm focus:outline-none"
                />
              </div>
            </div>
            <div className="px-6 py-4 bg-carbon-50/70 border-t border-carbon-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-carbon-200 bg-white text-xs font-semibold text-carbon-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!regName.trim()}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {editingId ? 'Guardar' : 'Crear Caja'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
