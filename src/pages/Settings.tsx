import type { ReactNode } from "react";
import { Palette, Bell, Info, SlidersHorizontal, MonitorCog } from "lucide-react";
import { useAppInfo } from "../hooks/useAppInfo";
import { useMonitors } from "../hooks/useMonitors";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Select } from "../components/ui/Menu";
import { Toggle } from "../components/ui/Toggle";
import { SOUND_OPTIONS, playSound } from "../lib/sound";
import { resetSettings, settingsStore, updateSettings } from "../stores/settingsStore";
import type { InterfaceDensity, MessageSound, StartupBehaviour, ThemeMode } from "../types";
import type { TimerFormat } from "../lib/time";

const DENSITIES: InterfaceDensity[] = ["comfortable", "compact"];
const THEMES: ThemeMode[] = ["dark", "light"];
const STARTUP: StartupBehaviour[] = ["dashboard", "restore"];
const FORMATS: TimerFormat[] = ["hh:mm:ss", "mm:ss"];
const ADJUSTMENT_MINUTES = [1, 2, 5, 10, 15, 30, 60];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium tracking-[0.1em] text-text-faint uppercase">
        {label}
      </span>
      {children}
    </label>
  );
}

export default function SettingsPage() {
  const { settings } = settingsStore.use();
  const { monitors } = useMonitors();
  const { info, error } = useAppInfo();

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
      <Card>
        <CardHeader
          icon={<SlidersHorizontal size={16} />}
          eyebrow="General"
          title="Startup & behaviour"
          subtitle="How Chimer behaves when it launches and while running."
        />
        <div className="grid grid-cols-1 gap-4 px-5 pb-5 md:grid-cols-3">
          <Field label="Startup behaviour">
            <Select
              value={settings.general.startupBehaviour}
              options={STARTUP.map((value) => ({
                value,
                label: value === "dashboard" ? "Open dashboard" : "Restore last session",
              }))}
              onChange={(value) =>
                updateSettings("general", { startupBehaviour: value as StartupBehaviour })
              }
            />
          </Field>

          <Field label="Default timer format">
            <Select
              value={settings.general.defaultTimerFormat}
              options={FORMATS.map((value) => ({ value, label: value }))}
              onChange={(value) =>
                updateSettings("general", { defaultTimerFormat: value as TimerFormat })
              }
            />
          </Field>

          <Field label="Timer adjustment interval">
            <Select
              value={settings.general.timerAdjustmentMinutes}
              options={ADJUSTMENT_MINUTES.map((minutes) => ({
                value: minutes,
                label: `${minutes} ${minutes === 1 ? "minute" : "minutes"}`,
              }))}
              onChange={(value) =>
                updateSettings("general", { timerAdjustmentMinutes: Number(value) })
              }
            />
          </Field>

          <div className="rounded-xl border border-border bg-inset px-4">
            <Toggle
              checked={settings.general.confirmBeforeStopping}
              onChange={(confirmBeforeStopping) =>
                updateSettings("general", { confirmBeforeStopping })
              }
              label="Confirm before stopping"
              description="Ask for confirmation when a running timer is stopped."
            />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          icon={<Palette size={16} />}
          eyebrow="Appearance"
          title="Theme & density"
          subtitle="Changes apply instantly across both windows."
        />
        <div className="grid grid-cols-1 gap-4 px-5 pb-5 md:grid-cols-3">
          <Field label="Accent colour">
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={settings.appearance.accentColor}
                onChange={(event) =>
                  updateSettings("appearance", { accentColor: event.currentTarget.value })
                }
                className="h-10 w-14 cursor-pointer rounded-xl border border-border bg-elevated p-1"
              />
              <span className="font-mono text-[13px] text-text-muted">
                {settings.appearance.accentColor.toUpperCase()}
              </span>
            </div>
          </Field>

          <Field label="Interface density">
            <Select
              value={settings.appearance.density}
              options={DENSITIES.map((value) => ({ value, label: value }))}
              onChange={(value) =>
                updateSettings("appearance", { density: value as InterfaceDensity })
              }
            />
          </Field>

          <Field label="Theme">
            <Select
              value={settings.appearance.theme}
              options={THEMES.map((value) => ({
                value,
                label: value === "dark" ? "Dark" : "Light",
              }))}
              onChange={(value) => updateSettings("appearance", { theme: value as ThemeMode })}
            />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader
          icon={<MonitorCog size={16} />}
          eyebrow="Display"
          title="Presentation defaults"
          subtitle="Used when the display window is opened."
        />
        <div className="grid grid-cols-1 gap-4 px-5 pb-5 md:grid-cols-3">
          <Field label="Default monitor">
            <Select
              value={settings.display.defaultMonitorKey ?? ""}
              options={[
                { value: "", label: "Follow the primary monitor" },
                ...monitors.map((monitor, index) => ({
                  value: monitor.key,
                  label: `${monitor.name ?? `Display ${index + 1}`}${monitor.isPrimary ? " (primary)" : ""}`,
                })),
              ]}
              onChange={(value) =>
                updateSettings("display", { defaultMonitorKey: value || null })
              }
            />
          </Field>

          <div className="rounded-xl border border-border bg-inset px-4">
            <Toggle
              checked={settings.display.startFullscreen}
              onChange={(startFullscreen) => updateSettings("display", { startFullscreen })}
              label="Start fullscreen"
              description="Applied the next time the display window opens."
            />
          </div>

          <div className="rounded-xl border border-border bg-inset px-4">
            <Toggle
              checked={settings.display.alwaysOnTop}
              onChange={(alwaysOnTop) => updateSettings("display", { alwaysOnTop })}
              label="Always on top"
              description="Applied the next time the display window opens."
            />
          </div>
        </div>
        <p className="px-5 pb-5 text-[12px] text-text-faint">
          Layout, typography, colours and message presentation live on the Display Window page, where
          they are previewed live.
        </p>
      </Card>

      <Card>
        <CardHeader
          icon={<Bell size={16} />}
          eyebrow="Notifications"
          title="Sounds"
          subtitle="Audio cues for warnings, stage changes and completion."
        />
        <div className="grid grid-cols-1 gap-4 px-5 pb-5 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-border bg-inset px-4">
            <Toggle
              checked={settings.notifications.soundsEnabled}
              onChange={(soundsEnabled) => updateSettings("notifications", { soundsEnabled })}
              label="Enable sounds"
              description="Master switch for all audio feedback."
            />
          </div>

          <Field label="Completion sound">
            <div className="flex items-center gap-2">
              <Select
                value={settings.notifications.completionSound}
                options={SOUND_OPTIONS}
                disabled={!settings.notifications.soundsEnabled}
                onChange={(value) =>
                  updateSettings("notifications", { completionSound: value as MessageSound })
                }
              />
              <Button
                size="sm"
                disabled={!settings.notifications.soundsEnabled}
                onClick={() => playSound(settings.notifications.completionSound)}
                title="Play the selected sound through the machine's speakers"
              >
                Preview
              </Button>
            </div>
          </Field>

          <div className="rounded-xl border border-border bg-inset px-4">
            <Toggle
              checked={settings.notifications.warningSounds}
              disabled={!settings.notifications.soundsEnabled}
              onChange={(warningSounds) => updateSettings("notifications", { warningSounds })}
              label="Warning sounds"
              description="Play the stage's message sound at its warning points."
            />
          </div>

          <div className="rounded-xl border border-border bg-inset px-4">
            <Toggle
              checked={settings.notifications.stageSounds}
              disabled={!settings.notifications.soundsEnabled}
              onChange={(stageSounds) => updateSettings("notifications", { stageSounds })}
              label="Stage sounds"
              description="Play a cue when each stage begins."
            />
            <Toggle
              checked={settings.notifications.sessionSounds}
              disabled={!settings.notifications.soundsEnabled}
              onChange={(sessionSounds) => updateSettings("notifications", { sessionSounds })}
              label="Session sounds"
              description="Play a cue when the whole session finishes."
            />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          icon={<Info size={16} />}
          eyebrow="About"
          title="Runtime information"
          subtitle="Read from the Rust backend over the Tauri IPC bridge."
        />
        <div className="flex items-center justify-between gap-4 px-5 pb-5">
          <dl className="grid grid-cols-3 gap-6 text-[13px]">
            <div>
              <dt className="text-text-faint">Application</dt>
              <dd className="mt-0.5 text-text">{info?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-text-faint">Version</dt>
              <dd className="mt-0.5 font-mono text-text">{info?.version ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-text-faint">Runtime</dt>
              <dd className="mt-0.5 font-mono text-text">{info?.runtime ?? "—"}</dd>
            </div>
          </dl>
          <Button onClick={resetSettings}>Reset to defaults</Button>
        </div>
        {error ? (
          <p className="px-5 pb-5 text-[12px] text-danger">Backend unavailable: {error}</p>
        ) : null}
      </Card>
    </div>
  );
}
