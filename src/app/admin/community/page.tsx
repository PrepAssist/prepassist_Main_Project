"use client";

import { useState } from "react";
import AdminPostsTab from "@/components/admin/community/AdminPostsTab";
import AdminUsersTab from "@/components/admin/community/AdminUsersTab";
import AdminChannelsTab from "@/components/admin/community/AdminChannelsTab";
import AdminReportsTab from "@/components/admin/community/AdminReportsTab";
import AdminSettingsTab from "@/components/admin/community/AdminSettingsTab";

type AdminCommunityTab = "posts" | "users" | "channels" | "reports" | "settings";

const TABS: { id: AdminCommunityTab; label: string }[] = [
  { id: "posts", label: "Posts" },
  { id: "users", label: "Users" },
  { id: "channels", label: "Channels" },
  { id: "reports", label: "Reports & Flagged" },
  { id: "settings", label: "Settings" },
];

export default function AdminCommunityControlPage() {
  const [activeTab, setActiveTab] = useState<AdminCommunityTab>("posts");

  return (
    <div className="space-y-6 pb-12 max-w-6xl mx-auto">
      {/* Header */}
      <div className="space-y-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Community Control
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Moderation, access controls, and global settings for the Community Hub.
          </p>
        </div>

        {/* 5-Tab Underline Navigation */}
        <nav
          aria-label="Community control sections"
          className="flex items-center gap-6 overflow-x-auto no-scrollbar -mb-px"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`!min-h-[40px] relative pb-3 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors border-b-2 ${
                  active
                    ? "border-slate-900 text-slate-900"
                    : "border-transparent text-slate-500 hover:text-slate-900 hover:border-slate-300"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active Section */}
      {activeTab === "posts" && <AdminPostsTab />}
      {activeTab === "users" && <AdminUsersTab />}
      {activeTab === "channels" && <AdminChannelsTab />}
      {activeTab === "reports" && <AdminReportsTab />}
      {activeTab === "settings" && <AdminSettingsTab />}
    </div>
  );
}
