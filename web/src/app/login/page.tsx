"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Printer, Shield } from "lucide-react";
import { Button, Card } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }
      if (data.user.role === "super_admin") {
        router.push("/admin");
      } else {
        router.push("/dashboard");
      }
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
      <Card className="w-full max-w-md p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Printer className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Scan2Print Sign In</h1>
            <p className="text-xs text-slate-500">Shopkeeper & Platform Admin Portal</p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-3">
          <div>
            <label className="text-xs font-medium text-slate-600">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            <Lock className="h-4 w-4" />
            {loading ? "Signing in..." : "Sign In"}
          </Button>
        </form>

        <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2">
          <p className="text-xs font-medium text-slate-500">Development Demo Accounts:</p>
          <div className="grid grid-cols-1 gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setEmail("sharma@scan2print.dev");
                setPassword("DemoShop123!");
              }}
            >
              Shopkeeper 1 (Sharma Xerox)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setEmail("campus@scan2print.dev");
                setPassword("DemoShop123!");
              }}
            >
              Shopkeeper 2 (Campus Print Hub)
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setEmail("admin@scan2print.dev");
                setPassword("DemoAdmin123!");
              }}
            >
              <Shield className="h-3.5 w-3.5" /> Super Admin
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
