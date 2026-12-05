"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { NetworkStatusIndicator } from "@/components/pwa";
import {
  LogOut,
  Settings,
  Menu,
  Building2,
  Store,
  LayoutGrid,
  Check,
  Bell,
} from "lucide-react";
import { useTestNotification } from "@/lib/hooks/useTestNotification";
import { useBoutiqueContext } from "@/lib/hooks/useBoutiqueContext";
import { warehouseLabel } from "@/lib/utils/boutique";

interface HeaderProps {
  onMenuClick?: () => void;
}

export function Header({ onMenuClick }: HeaderProps) {
  const { user, signOut, switchWarehouse, activeWarehouseId } = useAuth();
  const { currentWarehouse, mainWarehouse, boutiques, isGlobalView } = useBoutiqueContext();
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const { sendTestNotification, loading: testNotifLoading } = useTestNotification();
  const isAdmin = user?.role === "admin";

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
      router.push("/login");
    } catch (error) {
      console.error("Erreur lors de la déconnexion:", error);
      setIsSigningOut(false);
    }
  };

  const handleSwitchWarehouse = async (warehouseId: string | null) => {
    const current = activeWarehouseId ?? null;
    if ((warehouseId === current) || isSwitching) return;

    setIsSwitching(true);
    try {
      await switchWarehouse(warehouseId);
      window.location.reload(); // Recharger pour appliquer le changement de contexte
    } catch (error) {
      console.error("Erreur lors du changement de boutique:", error);
      setIsSwitching(false);
    }
  };

  const getUserInitials = () => {
    if (!user) return "?";
    const displayName = user.displayName || user.email;
    if (!displayName) return "?";
    return displayName
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b bg-background/80 backdrop-blur-sm px-6">
      <div className="flex flex-1 items-center gap-4">
        {/* Hamburger menu button - visible only on mobile */}
        {onMenuClick && (
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden hover:bg-primary/10"
            onClick={onMenuClick}
          >
            <Menu className="h-6 w-6" />
          </Button>
        )}

        {/* Spacer pour pousser le contenu utilisateur à droite */}
        <div className="flex-1" />

        <div className="flex items-center gap-1 sm:gap-3 shrink-0 overflow-x-auto">
          {/* Indicateur de statut réseau */}
          <NetworkStatusIndicator />

          {/* Bouton de test notification - DEBUG */}
          {process.env.NEXT_PUBLIC_ENABLE_DEBUG_NOTIFS === 'true' && (
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                console.log('[Header] Clic sur bouton test notification');
                sendTestNotification();
              }}
              disabled={testNotifLoading}
              className="shrink-0 hover:border-primary/50 hover:bg-primary/5"
              title="Envoyer une notification de test aux admins"
            >
              <Bell className={`h-4 w-4 ${testNotifLoading ? 'animate-pulse' : ''}`} />
            </Button>
          )}

          {/* Contexte boutique : badge employé / sélecteur admin */}
          {!isAdmin ? (
            <div className="flex flex-col items-end shrink-0">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Store className="h-4 w-4" />
                <span>{currentWarehouse?.name ?? "Dépôt principal"}</span>
              </div>
              {!user?.warehouseId && (
                <span className="text-xs text-amber-600 hidden sm:inline">
                  Aucune boutique affectée — parlez-en à l&apos;administrateur.
                </span>
              )}
            </div>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="gap-2 hover:border-primary/50 hover:bg-primary/5 transition-all"
                  disabled={isSwitching}
                >
                  {isGlobalView ? <LayoutGrid className="h-4 w-4" /> : <Store className="h-4 w-4" />}
                  <span className="hidden sm:inline">
                    {isGlobalView ? "Global (toutes)" : (currentWarehouse?.name ?? "Global (toutes)")}
                  </span>
                  <span className="sm:hidden">
                    {isGlobalView ? "Global" : (currentWarehouse?.name.slice(0, 15) ?? "Global")}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-medium">Contexte de travail</p>
                    <p className="text-xs text-muted-foreground">
                      Global, dépôt principal ou boutique
                    </p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => handleSwitchWarehouse(null)}
                  className="flex items-center justify-between hover:bg-primary/5"
                >
                  <div className="flex items-center gap-2">
                    <LayoutGrid className="h-4 w-4 text-muted-foreground" />
                    <span>Global (toutes)</span>
                  </div>
                  {isGlobalView && <Check className="h-4 w-4 text-primary" />}
                </DropdownMenuItem>
                {mainWarehouse && (
                  <DropdownMenuItem
                    onClick={() => handleSwitchWarehouse(mainWarehouse.id)}
                    className="flex items-center justify-between hover:bg-primary/5"
                  >
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <span>{warehouseLabel(mainWarehouse)}</span>
                    </div>
                    {activeWarehouseId === mainWarehouse.id && <Check className="h-4 w-4 text-primary" />}
                  </DropdownMenuItem>
                )}
                {boutiques.map((boutique) => (
                  <DropdownMenuItem
                    key={boutique.id}
                    onClick={() => handleSwitchWarehouse(boutique.id)}
                    className="flex items-center justify-between hover:bg-primary/5"
                  >
                    <div className="flex items-center gap-2">
                      <Store className="h-4 w-4 text-muted-foreground" />
                      <span>{boutique.name}</span>
                    </div>
                    {activeWarehouseId === boutique.id && <Check className="h-4 w-4 text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {/* User info - hidden on mobile */}
          <div className="text-right text-sm hidden md:block">
            <p className="font-medium">{user?.displayName || user?.email}</p>
            <p className="text-xs text-muted-foreground capitalize">
              {user?.role === "admin" ? "Administrateur" : "Employé"}
            </p>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="relative h-10 w-10 rounded-full hover:bg-primary/10 transition-colors"
              >
                <Avatar className="h-10 w-10 ring-2 ring-primary/20">
                  <AvatarFallback className="bg-linear-to-br from-primary to-primary/80 text-primary-foreground font-semibold">
                    {getUserInitials()}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">
                    {user?.displayName || "Utilisateur"}
                  </p>
                  <p className="text-xs leading-none text-muted-foreground">
                    {user?.email}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => router.push("/settings")} className="hover:bg-primary/5">
                <Settings className="mr-2 h-4 w-4" />
                Paramètres
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleSignOut} disabled={isSigningOut} className="hover:bg-destructive/10 focus:bg-destructive/10">
                <LogOut className="mr-2 h-4 w-4" />
                {isSigningOut ? "Déconnexion..." : "Se déconnecter"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
