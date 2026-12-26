"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Building2,
  CreditCard,
  Layers,
  LogOut,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import { formatINR } from "@/lib/pricing";
import type { AuditLog, Payment, Shop, ShopStatus, Subscription, SubscriptionPlan } from "@/lib/types";

interface AdminOverview {
  totalShops: number;
  activeShops: number;
  inactiveShops: number;
  totalOrders: number;
  platformRevenuePaise: number;
  mrrPaise: number;
  shops: Array<Shop & { subscription?: Subscription; plan?: SubscriptionPlan; ordersCount: number }>;
  plans: SubscriptionPlan[];
  devices: Array<{ id: string; deviceName: string; shopName: string; isOnline: boolean; isRevoked: boolean }>;
  payments: Payment[];
  auditLogs: AuditLog[];
}

export default function SuperAdminPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"shops" | "plans" | "devices" | "payments" | "logs">("shops");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ShopStatus>("all");
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  async function load() {
    try {
      const res = await fetch("/api/admin/overview");
      if (res.status === 401 || res.status === 403) {
        router.push("/login");
        return;
      }
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function updateShop(
    shopId: string,
    patch: {
      status?: ShopStatus;
      planCode?: SubscriptionPlan["code"];
      subscriptionStatus?: Subscription["status"];
      extendDays?: number;
      autoPrintEnabled?: boolean;
    }
  ) {
    setData((prev) => {
      if (!prev) return prev;
      const nextPlan = patch.planCode ? prev.plans.find((p) => p.code === patch.planCode) : undefined;
      const nextShops = prev.shops.map((s) =>
        s.id === shopId
          ? {
              ...s,
              ...(patch.status ? { status: patch.status } : {}),
              ...(patch.autoPrintEnabled !== undefined ? { autoPrintEnabled: patch.autoPrintEnabled } : {}),
              ...(nextPlan ? { plan: nextPlan } : {}),
              ...(patch.subscriptionStatus && s.subscription
                ? { subscription: { ...s.subscription, status: patch.subscriptionStatus } }
                : {}),
            }
          : s
      );
      return {
        ...prev,
        shops: nextShops,
        activeShops: nextShops.filter((s) => s.status === "active").length,
        inactiveShops: nextShops.filter((s) => s.status !== "active").length,
      };
    });

    await fetch(`/api/admin/shops/${shopId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    showToast("Shop updated ✓");
    load();
  }

  async function deleteShop(shopId: string, name: string) {
    if (!window.confirm(`Delete shop "${name}" permanently? This cannot be undone.`)) return;
    setData((prev) =>
      prev
        ? {
            ...prev,
            shops: prev.shops.filter((s) => s.id !== shopId),
            totalShops: Math.max(0, prev.totalShops - 1),
          }
        : prev
    );
    await fetch(`/api/admin/shops/${shopId}`, { method: "DELETE" });
    showToast(`Deleted ${name}`);
    load();
  }

  async function updatePlan(
    planId: string,
    patch: { priceMonthlyPaise?: number; maxPrinters?: number; maxMonthlyOrders?: number; trialDays?: number }
  ) {
    await fetch("/api/admin/plans", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, ...patch }),
    });
    showToast("Plan updated ✓");
    load();
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const filteredShops = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.shops.filter((s) => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.city || "").toLowerCase().includes(q)
      );
    });
  }, [data, search, statusFilter]);

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="mx-auto max-w-7xl space-y-4 animate-pulse">
          <div className="h-14 rounded-2xl bg-slate-200" />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-20 rounded-2xl bg-slate-200" />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-slate-200" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-blue-600" />
            <div>
              <h1 className="text-base font-bold">Scan2Print Super Admin</h1>
              <p className="text-xs text-slate-500">Multi-Tenant SaaS Control Plane (Zero access to customer ID documents)</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {toast && <Badge variant="success">{toast}</Badge>}
            <Button size="sm" variant="ghost" onClick={load}>
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={logout}>
              <LogOut className="h-4 w-4" /> Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-4">
        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Total Shops</p>
            <p className="text-2xl font-bold">{data.totalShops}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Active Shops</p>
            <p className="text-2xl font-bold text-emerald-600">{data.activeShops}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Inactive / Suspended</p>
            <p className="text-2xl font-bold text-amber-600">{data.inactiveShops}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Total Orders</p>
            <p className="text-2xl font-bold">{data.totalOrders}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Gross Print Volume</p>
            <p className="text-xl font-bold">{formatINR(data.platformRevenuePaise)}</p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">SaaS MRR</p>
            <p className="text-xl font-bold text-blue-600">{formatINR(data.mrrPaise)}</p>
          </Card>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={tab === "shops" ? "primary" : "outline"} onClick={() => setTab("shops")}>
            <Building2 className="h-4 w-4" /> Shops ({data.shops.length})
          </Button>
          <Button size="sm" variant={tab === "plans" ? "primary" : "outline"} onClick={() => setTab("plans")}>
            <Layers className="h-4 w-4" /> Subscription Plans ({data.plans.length})
          </Button>
          <Button size="sm" variant={tab === "devices" ? "primary" : "outline"} onClick={() => setTab("devices")}>
            <Users className="h-4 w-4" /> Print Agents ({data.devices.length})
          </Button>
          <Button size="sm" variant={tab === "payments" ? "primary" : "outline"} onClick={() => setTab("payments")}>
            <CreditCard className="h-4 w-4" /> Payments ({data.payments.length})
          </Button>
          <Button size="sm" variant={tab === "logs" ? "primary" : "outline"} onClick={() => setTab("logs")}>
            <Activity className="h-4 w-4" /> Audit Logs
          </Button>
        </div>

        {/* Shops Management */}
        {tab === "shops" && (
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search shop name, slug, city..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-sm outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["all", "active", "pending", "suspended", "inactive"] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    variant={statusFilter === st ? "primary" : "outline"}
                    onClick={() => setStatusFilter(st)}
                  >
                    {st.toUpperCase()}
                  </Button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Shop</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Plan &amp; Subscription</th>
                    <th className="px-4 py-3">Orders</th>
                    <th className="px-4 py-3">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredShops.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No shops match your filter.
                      </td>
                    </tr>
                  )}
                  {filteredShops.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{s.name}</div>
                        <div className="text-xs text-slate-500">/shop/{s.slug} · {s.city || "India"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={s.status === "active" ? "success" : s.status === "pending" ? "warning" : "danger"}>
                          {s.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={s.plan?.code || "free_trial"}
                            onChange={(e) => updateShop(s.id, { planCode: e.target.value as SubscriptionPlan["code"] })}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                          >
                            {data.plans.map((p) => (
                              <option key={p.id} value={p.code}>
                                {p.name} ({formatINR(p.priceMonthlyPaise)}/mo)
                              </option>
                            ))}
                          </select>
                          <select
                            value={s.subscription?.status || "trialing"}
                            onChange={(e) => updateShop(s.id, { subscriptionStatus: e.target.value as Subscription["status"] })}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                          >
                            <option value="trialing">trialing</option>
                            <option value="active">active</option>
                            <option value="past_due">past_due</option>
                            <option value="expired">expired</option>
                          </select>
                        </div>
                        {s.subscription?.currentPeriodEnd && (
                          <div className="text-[11px] text-slate-500">
                            Ends: {new Date(s.subscription.currentPeriodEnd).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-medium">{s.ordersCount}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {s.status !== "active" ? (
                            <Button size="sm" onClick={() => updateShop(s.id, { status: "active" })}>
                              Activate
                            </Button>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => updateShop(s.id, { status: "suspended" })}>
                              Suspend
                            </Button>
                          )}
                          <Button size="sm" variant="secondary" onClick={() => updateShop(s.id, { extendDays: 30 })}>
                            +30d
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => deleteShop(s.id, s.name)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* Plan Management */}
        {tab === "plans" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {data.plans.map((p) => (
              <Card key={p.id} className="p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold">{p.name}</h3>
                  <Badge>{p.code}</Badge>
                </div>
                <label className="block space-y-1">
                  <span className="text-slate-500">Monthly Price (₹)</span>
                  <input
                    type="number"
                    defaultValue={p.priceMonthlyPaise / 100}
                    onBlur={(e) => updatePlan(p.id, { priceMonthlyPaise: Math.max(0, Math.round(Number(e.target.value) * 100)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-slate-500">Max Printers</span>
                  <input
                    type="number"
                    defaultValue={p.maxPrinters}
                    onBlur={(e) => updatePlan(p.id, { maxPrinters: Math.max(1, Number(e.target.value)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-slate-500">Max Monthly Orders</span>
                  <input
                    type="number"
                    defaultValue={p.maxMonthlyOrders}
                    onBlur={(e) => updatePlan(p.id, { maxMonthlyOrders: Math.max(1, Number(e.target.value)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
                  />
                </label>
              </Card>
            ))}
          </div>
        )}

        {/* Print Agent Devices */}
        {tab === "devices" && (
          <Card className="p-4 space-y-3">
            <h2 className="font-semibold">Print Agent Devices</h2>
            {data.devices.length === 0 ? (
              <p className="text-xs text-slate-500">No paired print agent devices yet.</p>
            ) : (
              data.devices.map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs">
                  <div>
                    <div className="font-semibold">{d.deviceName}</div>
                    <div className="text-slate-500">{d.shopName}</div>
                  </div>
                  <Badge variant={d.isRevoked ? "danger" : d.isOnline ? "success" : "warning"}>
                    {d.isRevoked ? "Revoked" : d.isOnline ? "Online" : "Offline"}
                  </Badge>
                </div>
              ))
            )}
          </Card>
        )}

        {/* Payments */}
        {tab === "payments" && (
          <Card className="p-4 space-y-3">
            <h2 className="font-semibold">Recent Payment Records</h2>
            <div className="space-y-2 text-xs">
              {data.payments.length === 0 ? (
                <p className="text-slate-500">No payments recorded yet.</p>
              ) : (
                data.payments.map((pay) => (
                  <div key={pay.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5">
                    <div>
                      <span className="font-semibold">{formatINR(pay.amountPaise)}</span> · {pay.method}
                      <div className="text-[11px] text-slate-500">{new Date(pay.createdAt).toLocaleString()}</div>
                    </div>
                    <Badge variant={pay.status === "captured" ? "success" : pay.status === "refunded" ? "warning" : "info"}>
                      {pay.status}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </Card>
        )}

        {/* Audit Logs */}
        {tab === "logs" && (
          <Card className="p-4 space-y-3">
            <h2 className="font-semibold">System Audit Logs</h2>
            <div className="max-h-96 overflow-y-auto space-y-2 text-xs">
              {data.auditLogs.length === 0 ? (
                <p className="text-slate-500">No audit events recorded yet.</p>
              ) : (
                data.auditLogs.map((log) => (
                  <div key={log.id} className="rounded-lg border border-slate-200 p-2">
                    <span className="font-semibold">{log.action}</span> · {log.actorRole} ·{" "}
                    <span className="text-slate-500">{new Date(log.createdAt).toLocaleString()}</span>
                  </div>
                ))
              )}
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
