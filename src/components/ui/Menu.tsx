import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../lib/cn";
import { computeMenuPosition } from "../../lib/menuPosition";
import type { MenuAlign, MenuAnchorRect, MenuPosition, MenuSide } from "../../lib/menuPosition";

/**
 * Shared menu primitives for Chimer's application-owned menus.
 *
 * Everything from overflow/action menus and context menus to select menus is
 * built on the same floating surface, so spacing, radii, borders, shadows,
 * keyboard handling, dismissal and theming stay identical everywhere. The
 * surface is portalled to `document.body` so scroll containers and dialogs
 * never clip it, and it is repositioned against the viewport to avoid edges.
 */

export interface MenuSurfaceProps {
  open: boolean;
  /** Element or point the menu is anchored to. */
  anchor: HTMLElement | null | { x: number; y: number };
  onClose: () => void;
  children: ReactNode;
  align?: MenuAlign;
  side?: MenuSide;
  /** Element to return focus to when the menu is dismissed with Escape. */
  returnFocusTo?: HTMLElement | null;
  role?: "menu" | "listbox";
  label?: string;
  id?: string;
  className?: string;
  style?: CSSProperties;
  /** Invoked after the menu opens and receives focus. */
  onOpen?: () => void;
}

/** Portalled, collision-aware, keyboard-navigable menu surface. */
export function MenuSurface({
  open,
  anchor,
  onClose,
  children,
  align = "start",
  side = "bottom",
  returnFocusTo,
  role = "menu",
  label,
  id: surfaceId,
  className,
  style,
  onOpen,
}: MenuSurfaceProps) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const generatedId = useId();
  const menuId = surfaceId ?? generatedId;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const focusInitializedRef = useRef(false);

  const getAnchorRect = useCallback((): MenuAnchorRect | null => {
    if (!anchor) return null;
    if ("x" in anchor) {
      return { left: anchor.x, top: anchor.y, right: anchor.x, bottom: anchor.y, width: 0, height: 0 };
    }
    const rect = anchor.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    };
  }, [anchor]);

  const reposition = useCallback(() => {
    const rect = getAnchorRect();
    if (!rect) {
      setPosition(null);
      return;
    }
    const surface = surfaceRef.current;
    const size = {
      width: surface?.offsetWidth ?? 192,
      height: surface?.offsetHeight ?? 160,
    };
    setPosition(computeMenuPosition(rect, size, align, side));
  }, [align, getAnchorRect, side]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    reposition();
    const onViewportChange = () => reposition();
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [open, reposition]);

  // The surface is hidden until its first position is computed, so focusing it
  // has to wait for `position`; on reopens the ref resets to focus again.
  useEffect(() => {
    if (!open) {
      focusInitializedRef.current = false;
      return;
    }
    if (!position || focusInitializedRef.current) return;
    focusInitializedRef.current = true;
    const surface = surfaceRef.current;
    const selected = surface?.querySelector<HTMLElement>(
      "[data-menu-item][aria-selected='true'], [data-menu-item][aria-checked='true']",
    );
    (selected ?? surface)?.focus({ preventScroll: true });
    onOpen?.();
    // `onOpen` fires once per opening, not on every reposition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, position]);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (surfaceRef.current?.contains(target)) return;
      if (anchor && "contains" in anchor && anchor.contains(target)) return;
      onCloseRef.current();
    };
    const returnFocus = () =>
      (returnFocusTo ?? (anchor && "focus" in anchor ? anchor : null))?.focus({
        preventScroll: true,
      });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        returnFocus();
        return;
      }
      if (event.key === "Tab") {
        event.preventDefault();
        onCloseRef.current();
        returnFocus();
        return;
      }

      const surface = surfaceRef.current;
      if (!surface) return;
      const items = Array.from(
        surface.querySelectorAll<HTMLElement>("[data-menu-item]:not([data-disabled='true'])"),
      );
      if (items.length === 0) return;

      const current = items.indexOf(document.activeElement as HTMLElement);
      let next = -1;
      if (event.key === "ArrowDown") next = current < 0 ? 0 : (current + 1) % items.length;
      else if (event.key === "ArrowUp")
        next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = items.length - 1;

      if (next >= 0) {
        event.preventDefault();
        items[next].focus({ preventScroll: true });
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, anchor, returnFocusTo]);

  const animationSide = position?.side === "top" ? 6 : -6;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          ref={surfaceRef}
          id={menuId}
          role={role}
          aria-label={label}
          tabIndex={-1}
          initial={{ opacity: 0, y: animationSide, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: animationSide * 0.5, scale: 0.99 }}
          transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "fixed z-[60] min-w-[184px] overflow-y-auto overflow-x-hidden rounded-xl border border-border bg-card p-1.5 shadow-[var(--shadow-menu)] outline-none",
            className,
          )}
          style={{
            top: position?.top ?? -9999,
            left: position?.left ?? -9999,
            maxHeight: position?.maxHeight ?? undefined,
            visibility: position ? "visible" : "hidden",
            ...style,
          }}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

export interface MenuItemProps {
  children: ReactNode;
  onSelect?: () => void;
  icon?: ReactNode;
  /** Shows a trailing check / selected surface for radio-style items. */
  selected?: boolean;
  disabled?: boolean;
  danger?: boolean;
  shortcut?: string;
  className?: string;
  role?: "menuitem" | "menuitemradio" | "option";
}

/** One interactive row inside a menu or select list. */
export function MenuItem({
  children,
  onSelect,
  icon,
  selected = false,
  disabled = false,
  danger = false,
  shortcut,
  className,
  role = "menuitem",
}: MenuItemProps) {
  return (
    <button
      type="button"
      role={role}
      data-menu-item
      data-disabled={disabled ? "true" : undefined}
      aria-disabled={disabled || undefined}
      aria-checked={role === "menuitemradio" ? selected : undefined}
      aria-selected={role === "option" ? selected : undefined}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] font-medium transition-colors duration-150",
        "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent",
        danger
          ? "text-danger hover:bg-danger-soft active:bg-danger-soft"
          : selected
            ? "bg-accent-soft text-accent"
            : "text-text hover:bg-hover active:bg-elevated",
        disabled && "pointer-events-none opacity-40",
        className,
      )}
    >
      {icon ? (
        <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center", danger ? "text-danger" : selected ? "text-accent" : "text-text-muted")}>
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut ? (
        <span className="ml-2 shrink-0 font-mono text-[11px] text-text-faint">{shortcut}</span>
      ) : null}
      {selected ? <Check size={14} className="ml-1 shrink-0 text-accent" /> : null}
    </button>
  );
}

/** Non-interactive section heading inside a menu. */
export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium tracking-[0.1em] text-text-faint uppercase">
      {children}
    </div>
  );
}

/** Hairline separator between menu groups. */
export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-hairline" />;
}

export interface SelectOption {
  value: string | number;
  label: string;
  /** Optional section heading; consecutive options with the same group share a label. */
  group?: string;
  disabled?: boolean;
  icon?: ReactNode;
}

export interface SelectProps {
  value: string | number;
  options: SelectOption[];
  onChange: (value: string) => void;
  "aria-label"?: string;
  id?: string;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  align?: MenuAlign;
  side?: MenuSide;
  className?: string;
}

/**
 * Unified select menu. Uses the same floating surface as dropdown and context
 * menus, with listbox semantics and full keyboard support.
 */
export function Select({
  value,
  options,
  onChange,
  "aria-label": ariaLabel,
  id,
  disabled = false,
  size = "md",
  align = "start",
  side = "bottom",
  className,
}: SelectProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);

  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-elevated text-left text-text outline-none transition-colors duration-150",
          "hover:border-border-strong active:border-border-strong active:bg-hover focus-visible:border-accent/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          "disabled:pointer-events-none disabled:opacity-40",
          size === "sm"
            ? "h-8 rounded-lg pr-2 pl-2.5 text-[12px]"
            : size === "lg"
              ? "h-11 px-3 text-[13px]"
              : "h-10 px-3 text-[13px]",
          className,
        )}
      >
        <span className="truncate font-medium">{selected?.label ?? ""}</span>
        <ChevronDown
          size={size === "sm" ? 12 : 14}
          className={cn("shrink-0 text-text-faint transition-transform duration-150", open && "rotate-180")}
        />
      </button>

      <MenuSurface
        open={open}
        anchor={triggerRef.current}
        onClose={close}
        returnFocusTo={triggerRef.current}
        id={listboxId}
        role="listbox"
        label={ariaLabel}
        align={align}
        side={side}
        className="min-w-[var(--select-width,184px)]"
        style={
          triggerRef.current
            ? ({ "--select-width": `${triggerRef.current.offsetWidth}px` } as CSSProperties)
            : undefined
        }
      >
        {options.map((option, index) => (
          <div key={option.value}>
            {option.group && option.group !== options[index - 1]?.group ? (
              <>
                {index > 0 ? <MenuSeparator /> : null}
                <MenuLabel>{option.group}</MenuLabel>
              </>
            ) : null}
            <MenuItem
              role="option"
              icon={option.icon}
              selected={option.value === value}
              disabled={option.disabled}
              onSelect={() => {
                onChange(String(option.value));
                close();
                triggerRef.current?.focus({ preventScroll: true });
              }}
            >
              {option.label}
            </MenuItem>
          </div>
        ))}
      </MenuSurface>
    </>
  );
}
