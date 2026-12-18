"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Building2, LogOut, Shield, Users } from "lucide-react";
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

  async function updateShop(shopId: string, patch: { status?: ShopStatus; planCode?: SubscriptionPlan["code"] }) {
    // Optimistic UI update so status/plan changes feel instant
    setData((prev) => {
      if (!prev) return prev;
      const nextPlan = patch.planCode ? prev.plans.find((p) => p.code === patch.planCode) : undefined;
      const nextShops = prev.shops.map((s) =>
        s.id === shopId
          ? {
              ...s,
              ...(patch.status ? { status: patch.status } : {}),
              ...(nextPlan ? { plan: nextPlan } : {}),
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
    load();
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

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
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-blue-600" />
            <div>
              <h1 className="text-base font-bold">Scan2Print Super Admin</h1>
              <p className="text-xs text-slate-500">Multi-Tenant SaaS Control Plane (Zero access to customer ID documents)</p>
            </div>
          </div>
          <Button size="sm" variant="ghost" onClick={logout}>
            <LogOut className="h-4 w-4" /> Logout
          </Button>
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

        {/* Shops & Subscriptions */}
        <Card className="overflow-hidden">
          <div className="border-b border-slate-200 px-4 py-3 font-semibold flex items-center gap-2 dark:border-slate-800">
            <Building2 className="h-4 w-4" /> Registered Shops & Subscriptions
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-900">
                <tr>
                  <th className="px-4 py-3">Shop</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Orders</th>
                  <th className="px-4 py-3">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.shops.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-xs text-slate-500">/shop/{s.slug} · {s.city}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={s.status === "active" ? "success" : "danger"}>{s.status}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={s.plan?.code || "free_trial"}
                        onChange={(e) => updateShop(s.id, { planCode: e.target.value as SubscriptionPlan["code"] })}
                        className="rounded-lg border px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        {data.plans.map((p) => (
                          <option key={p.id} value={p.code}>
                            {p.name} ({formatINR(p.priceMonthlyPaise)}/mo)
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">{s.ordersCount}</td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        {s.status !== "active" ? (
                          <Button size="sm" onClick={() => updateShop(s.id, { status: "active" })}>
                            Approve / Activate
                          </Button>
                        ) : (
                          <Button size="sm" variant="danger" onClick={() => updateShop(s.id, { status: "suspended" })}>
                            Suspend
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Devices & Audit Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-4 space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><Users className="h-4 w-4" /> Print Agent Devices</h2>
            {data.devices.length === 0 ? (
              <p className="text-xs text-slate-500">No paired print agent devices yet.</p>
            ) : (
              data.devices.map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-xl border p-2.5 text-xs dark:border-slate-800">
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

          <Card className="p-4 space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><Activity className="h-4 w-4" /> System Audit Logs</h2>
            <div className="max-h-64 overflow-y-auto space-y-2 text-xs">
              {data.auditLogs.length === 0 ? (
                <p className="text-slate-500">No audit events recorded yet.</p>
              ) : (
                data.auditLogs.map((log) => (
                  <div key={log.id} className="rounded-lg border p-2 dark:border-slate-800">
                    <span className="font-semibold">{log.action}</span> · {log.actorRole} ·{" "}
                    <span className="text-slate-500">{new Date(log.createdAt).toLocaleTimeString()}</span>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
