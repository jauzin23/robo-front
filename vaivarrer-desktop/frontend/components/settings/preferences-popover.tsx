"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import { toast } from "sonner";
import {
  SlidersHorizontalIcon,
  type SlidersHorizontalIconHandle,
  RotateCcwIcon,
} from "@/components/ui/icons";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TimePicker } from "@/components/ui/time-picker";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  GetSettings,
  UpdateSettings,
  ResetSettings,
} from "@/bindings/vaivarrer-desktop/backend/config/service";
import { UserSettings } from "@/bindings/vaivarrer-desktop/backend/config/models";

const RESERVED_KEYS = new Set([
  "ESCAPE",
  "W",
  "A",
  "S",
  "D",
  "E",
  "SPACE",
  "SHIFT",
  "CONTROL",
  "ALT",
  "TAB",
  "ENTER",
  "F8",
]);

interface PreferencesPopoverProps {
  settings?: UserSettings | null;
  onSettingsChange?: (settings: UserSettings) => void;
}

export function PreferencesPopover({
  settings: initialSettings,
  onSettingsChange,
}: PreferencesPopoverProps) {
  const [open, setOpen] = useState(false);
  const iconRef = useRef<SlidersHorizontalIconHandle>(null);
  const isFirstMount = useRef(true);

  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    if (open) {
      iconRef.current?.startAnimation();
    } else {
      iconRef.current?.stopAnimation();
    }
  }, [open]);

  const [cameraSensitivity, setCameraSensitivity] = useState<
    "slow" | "normal" | "fast"
  >("normal");
  const [emergencyKey, setEmergencyKey] = useState("Q");
  const [isRecordingKey, setIsRecordingKey] = useState(false);

  // Meta da Sessão (Booleano + Configuração)
  const [goalEnabled, setGoalEnabled] = useState(true);
  const [goalType, setGoalType] = useState<
    "complete" | "stop_at_one" | "count" | "remaining" | "time"
  >("complete");
  const [goalValue, setGoalValue] = useState<number>(50);
  const [goalTime, setGoalTime] = useState<string>("02:00");
  const [goalAction, setGoalAction] = useState<
    | "f8_quit"
    | "shutdown_pc"
    | "lock_windows"
    | "stop_agent"
  >("f8_quit");

  // Notificações
  const [notifyDiscord, setNotifyDiscord] = useState<boolean>(true);

  const applySettings = (s: UserSettings) => {
    setCameraSensitivity(s.cameraSensitivity || "normal");
    setEmergencyKey(s.emergencyKey || "Q");

    if (s.goalType === "none") {
      setGoalEnabled(false);
    } else {
      setGoalEnabled(true);
      setGoalType(
        (s.goalType as "complete" | "stop_at_one" | "count" | "remaining" | "time") ||
          "complete",
      );
    }

    setGoalValue(s.goalValue && s.goalValue > 0 ? s.goalValue : 50);
    setGoalTime(s.goalTime || "02:00");
    const validGoalActions = ["f8_quit", "shutdown_pc", "lock_windows", "stop_agent"];
    setGoalAction(
      s.goalAction && validGoalActions.includes(s.goalAction)
        ? (s.goalAction as "f8_quit" | "shutdown_pc" | "lock_windows" | "stop_agent")
        : "f8_quit",
    );
    setNotifyDiscord(s.notifyDiscord ?? true);
  };

  useEffect(() => {
    if (initialSettings) {
      applySettings(initialSettings);
    } else {
      GetSettings()
        .then((s) => {
          if (s) applySettings(s);
        })
        .catch(() => {});
    }
  }, [initialSettings]);

  const saveChange = (
    newSens: "slow" | "normal" | "fast" = cameraSensitivity,
    newKey: string = emergencyKey,
    enabled: boolean = goalEnabled,
    newGoalType: "complete" | "stop_at_one" | "count" | "remaining" | "time" = goalType,
    newGoalVal: number = goalValue,
    newGoalTime: string = goalTime,
    newGoalAct:
      | "f8_quit"
      | "shutdown_pc"
      | "lock_windows"
      | "stop_agent" = goalAction,
    newNotify: boolean = notifyDiscord,
  ) => {
    const next = new UserSettings({
      cameraSensitivity: newSens,
      pauseOnAltTab: true,
      emergencyKey: newKey || "Q",
      goalType: enabled ? newGoalType : "none",
      goalValue:
        enabled && (newGoalType === "count" || newGoalType === "remaining")
          ? newGoalVal
          : 0,
      goalTime: newGoalTime || "02:00",
      goalAction: newGoalAct,
      notifyDiscord: newNotify,
    });
    void UpdateSettings(next).catch(() => {});
    onSettingsChange?.(next);
  };

  const handleSensitivityChange = (val: "slow" | "normal" | "fast") => {
    setCameraSensitivity(val);
    saveChange(val, emergencyKey);
  };

  const handleGoalToggle = (checked: boolean) => {
    setGoalEnabled(checked);
    saveChange(
      cameraSensitivity,
      emergencyKey,
      checked,
      goalType,
      goalValue,
      goalTime,
      goalAction,
      notifyDiscord,
    );
  };

  const handleGoalTypeChange = (
    val: "complete" | "stop_at_one" | "count" | "remaining" | "time",
  ) => {
    setGoalType(val);
    saveChange(
      cameraSensitivity,
      emergencyKey,
      goalEnabled,
      val,
      goalValue,
      goalTime,
      goalAction,
      notifyDiscord,
    );
  };

  const handleGoalValueChange = (val: number) => {
    const sanitized = Math.max(1, val);
    setGoalValue(sanitized);
    saveChange(
      cameraSensitivity,
      emergencyKey,
      goalEnabled,
      goalType,
      sanitized,
      goalTime,
      goalAction,
      notifyDiscord,
    );
  };

  const handleGoalTimeChange = (val: string) => {
    setGoalTime(val);
    saveChange(
      cameraSensitivity,
      emergencyKey,
      goalEnabled,
      goalType,
      goalValue,
      val,
      goalAction,
      notifyDiscord,
    );
  };

  const getRelativeTimeHelper = (timeStr: string) => {
    if (!timeStr || !timeStr.includes(":")) return null;
    const parts = timeStr.split(":");
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m)) return null;

    const now = new Date();
    const target = new Date();
    target.setHours(h, m, 0, 0);

    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }

    const diffMs = target.getTime() - now.getTime();
    const diffMins = Math.round(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const remMins = diffMins % 60;

    if (diffHours === 0) {
      return `daqui a ${remMins} min`;
    }
    if (remMins === 0) {
      return `daqui a ${diffHours}h`;
    }
    return `daqui a ${diffHours}h ${remMins}m`;
  };

  const handleGoalActionChange = (
    val:
      | "f8_quit"
      | "shutdown_pc"
      | "lock_windows"
      | "stop_agent",
  ) => {
    setGoalAction(val);
    saveChange(
      cameraSensitivity,
      emergencyKey,
      goalEnabled,
      goalType,
      goalValue,
      goalTime,
      val,
      notifyDiscord,
    );
  };

  const handleNotifyDiscordChange = (val: boolean) => {
    setNotifyDiscord(val);
    saveChange(
      cameraSensitivity,
      emergencyKey,
      goalEnabled,
      goalType,
      goalValue,
      goalTime,
      goalAction,
      val,
    );
  };

  const handleReset = async () => {
    try {
      const s = await ResetSettings();
      if (s) {
        applySettings(s);
        onSettingsChange?.(s);
        setIsRecordingKey(false);
      }
    } catch {
      toast.error("Falha ao restaurar.");
    }
  };

  // Gravação de tecla interativa
  useEffect(() => {
    if (!isRecordingKey) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const rawKey = e.key.toUpperCase();

      if (rawKey === "ESCAPE") {
        setIsRecordingKey(false);
        return;
      }

      if (RESERVED_KEYS.has(rawKey)) {
        toast.warning("Tecla reservada", {
          description:
            "W, A, S, D, E, Espaço, F8, Shift, Alt e Ctrl são usadas para controlo.",
        });
        setIsRecordingKey(false);
        return;
      }

      let finalKey = rawKey;
      if (e.code.startsWith("Key")) {
        finalKey = e.code.replace("Key", "");
      } else if (e.code.startsWith("Digit")) {
        finalKey = e.code.replace("Digit", "");
      }

      setEmergencyKey(finalKey);
      setIsRecordingKey(false);
      saveChange(cameraSensitivity, finalKey);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [
    isRecordingKey,
    cameraSensitivity,
    goalEnabled,
    goalType,
    goalValue,
    goalTime,
    goalAction,
    notifyDiscord,
  ]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className={cn(
            "size-9 shrink-0 rounded-xl text-muted-foreground hover:text-foreground cursor-pointer transition-colors shadow-xs",
            open && "border-ring ring-1 ring-ring/50 text-foreground",
          )}
          title="Definições da sessão"
        >
          <SlidersHorizontalIcon
            ref={iconRef}
            open={open}
            size={16}
            className="size-4"
          />
          <span className="sr-only">Definições da sessão</span>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 p-4 rounded-xl border border-border bg-popover shadow-lg select-none space-y-4 max-h-[min(520px,85vh)] overflow-y-auto"
        onPointerDownOutside={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest?.(".vaivarrer-time-popup, .ant-picker-dropdown")) {
            e.preventDefault();
          }
        }}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between pb-2 border-b border-border/60">
          <div className="space-y-0.5">
            <h4 className="text-xs font-semibold text-foreground">
              Definições da Sessão
            </h4>
            <p className="text-[11px] text-muted-foreground">
              Preferências e limites da automação.
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
            title="Restaurar predefinições"
          >
            <RotateCcwIcon size={12} />
            <span>Repor</span>
          </Button>
        </div>

        {/* Controlos Principais */}
        <div className="space-y-3">
          {/* Sensibilidade */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label className="text-xs font-medium text-foreground">
                Sensibilidade
              </Label>
            </div>
            <Select
              value={cameraSensitivity}
              onValueChange={(val: "slow" | "normal" | "fast") =>
                handleSensitivityChange(val)
              }
            >
              <SelectTrigger className="w-28 h-8 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="slow" className="text-xs">
                  Lenta
                </SelectItem>
                <SelectItem value="normal" className="text-xs">
                  Normal
                </SelectItem>
                <SelectItem value="fast" className="text-xs">
                  Rápida
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Tecla de Paragem */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label className="text-xs font-medium text-foreground">
                Tecla de paragem
              </Label>
            </div>
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={() => setIsRecordingKey(true)}
              className={cn(
                "h-8 min-w-10 px-2 font-mono text-xs font-semibold transition-all cursor-pointer",
                isRecordingKey &&
                  "border-primary ring-2 ring-primary/20 text-primary animate-pulse",
              )}
              title="Clica para gravar nova tecla"
            >
              {isRecordingKey ? "Prime..." : emergencyKey}
            </Button>
          </div>
        </div>

        {/* Separador */}
        <div className="h-px bg-border/60" />

        {/* Meta da Sessão */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <Label
                htmlFor="goal-switch"
                className="text-xs font-medium text-foreground cursor-pointer"
              >
                Definir meta
              </Label>
              <span className="text-[10px] text-muted-foreground">
                Fazer X ao atingir um objetivo
              </span>
            </div>
            <Switch
              id="goal-switch"
              checked={goalEnabled}
              onCheckedChange={handleGoalToggle}
              className="cursor-pointer"
            />
          </div>

          {goalEnabled && (
            <div className="rounded-lg border border-border/60 bg-muted/30 p-2.5 space-y-2.5">
              {/* Critério */}
              <div className="space-y-1">
                <Label className="text-[11px] font-medium text-muted-foreground">
                  Critério
                </Label>
                <Select
                  value={goalType}
                  onValueChange={(val: any) => handleGoalTypeChange(val)}
                >
                  <SelectTrigger className="w-full h-8 text-xs bg-background">
                    <SelectValue placeholder="Selecionar critério" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="complete" className="text-xs">
                      Concluir tudo
                    </SelectItem>
                    <SelectItem value="stop_at_one" className="text-xs">
                      Parar em 1 restante
                    </SelectItem>
                    <SelectItem value="count" className="text-xs">
                      Quantidade alvo
                    </SelectItem>
                    <SelectItem value="remaining" className="text-xs">
                      Limite restante
                    </SelectItem>
                    <SelectItem value="time" className="text-xs">
                      Horário específico
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Input Numérico Condicional */}
              {(goalType === "count" || goalType === "remaining") && (
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium text-muted-foreground">
                    {goalType === "count"
                      ? "Quantidade alvo"
                      : "Restantes para parar"}
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    value={goalValue || ""}
                    onChange={(e) =>
                      handleGoalValueChange(parseInt(e.target.value, 10) || 0)
                    }
                    placeholder={goalType === "count" ? "50" : "5"}
                    className="h-8 text-xs font-mono bg-background"
                  />
                </div>
              )}

              {/* Seletor de Horário */}
              {goalType === "time" && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label
                      htmlFor="goal-time-input"
                      className="text-[11px] font-medium text-muted-foreground"
                    >
                      Hora de paragem
                    </Label>
                    {getRelativeTimeHelper(goalTime) && (
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {getRelativeTimeHelper(goalTime)}
                      </span>
                    )}
                  </div>
                  <TimePicker
                    id="goal-time-input"
                    value={goalTime || "02:00"}
                    onChange={(val) => handleGoalTimeChange(val)}
                  />
                </div>
              )}

              {/* Ação ao Terminar (Predefinições) */}
              <div className="space-y-1.5">
                <Label
                  htmlFor="goal-action-select"
                  className="text-[11px] font-medium text-muted-foreground"
                >
                  Ação ao terminar
                </Label>
                <Select
                  value={goalAction}
                  onValueChange={(val: any) => handleGoalActionChange(val)}
                >
                  <SelectTrigger
                    id="goal-action-select"
                    className="w-full h-8 text-xs bg-background cursor-pointer"
                  >
                    <SelectValue placeholder="Selecionar ação predefinida" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="f8_quit" className="text-xs cursor-pointer">
                      Fechar Jogo
                    </SelectItem>
                    <SelectItem value="stop_agent" className="text-xs cursor-pointer">
                      Manter jogo aberto (Apenas parar bot)
                    </SelectItem>
                    <SelectItem value="shutdown_pc" className="text-xs cursor-pointer">
                      Desligar computador
                    </SelectItem>
                    <SelectItem value="lock_windows" className="text-xs cursor-pointer">
                      Bloquear Windows
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
        </div>

        {/* Separador */}
        <div className="h-px bg-border/60" />

        {/* Notificações Discord */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <Label
              htmlFor="discord-switch"
              className="text-xs font-medium text-foreground cursor-pointer"
            >
              Notificação no Discord
            </Label>
          </div>
          <Switch
            id="discord-switch"
            checked={notifyDiscord}
            onCheckedChange={handleNotifyDiscordChange}
            className="cursor-pointer"
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
