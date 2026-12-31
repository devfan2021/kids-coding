import { requirePageRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["admin"], "/settings");
  return children;
}
