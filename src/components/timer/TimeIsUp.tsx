import type { CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { TargetAndTransition, Transition } from "framer-motion";
import { cn } from "../../lib/cn";
import type { TimeUpAnimation } from "../../types";

/**
 * The completion warning colour, fixed by the timer specification rather than
 * taken from the theme palette. The display style may override it.
 */
const TIME_UP_COLOR = "#ff4545";
const RESTING_COLOR = "#f4f4f5";

/** Stable animation targets/transitions so unrelated re-renders never restart a loop. */
const REDUCED_INITIAL: TargetAndTransition = { opacity: 0.9 };
const REDUCED_ANIMATE: TargetAndTransition = { opacity: 1 };
const REDUCED_TRANSITION: Transition = { duration: 0.2 };

const SUBTLE_INITIAL: TargetAndTransition = { color: RESTING_COLOR, opacity: 0.85 };
const SUBTLE_ANIMATE: TargetAndTransition = { color: TIME_UP_COLOR, opacity: 1 };
const SUBTLE_TRANSITION: Transition = {
  duration: 0.6,
  ease: "easeOut",
  repeat: Infinity,
  repeatType: "reverse",
};

const STANDARD_INITIAL: TargetAndTransition = { opacity: 0.8, scale: 0.985 };
const STANDARD_ANIMATE: TargetAndTransition = {
  opacity: [0.8, 1, 0.72, 1, 0.8],
  scale: [0.985, 1.03, 0.995, 1, 0.985],
};
const STANDARD_TRANSITION: Transition = {
  duration: 0.8,
  ease: "easeInOut",
  repeat: Infinity,
};

const NO_GLOW = "0 0 0px rgba(255, 69, 69, 0)";

const STRONG_INITIAL: TargetAndTransition = {
  opacity: 1,
  scale: 1,
  textShadow: NO_GLOW,
};
const STRONG_ANIMATE: TargetAndTransition = {
  opacity: [1, 0.55, 1, 0.55, 1, 0.55, 1],
  scale: [1, 1.045, 1, 1.045, 1, 1.045, 1],
  textShadow: [
    NO_GLOW,
    "0 0 28px rgba(255, 69, 69, 0.78)",
    "0 0 10px rgba(255, 69, 69, 0.35)",
    "0 0 28px rgba(255, 69, 69, 0.78)",
    "0 0 10px rgba(255, 69, 69, 0.35)",
    "0 0 28px rgba(255, 69, 69, 0.78)",
    NO_GLOW,
  ],
};
const STRONG_TRANSITION: Transition = {
  duration: 1.2,
  ease: "easeInOut",
  repeat: Infinity,
};

export interface TimeIsUpProps {
  /** Type scale for the call site. */
  className?: string;
  /** Optional colour override supplied by the presentation style. */
  style?: CSSProperties;
  /** Completion animation preset (`subtle`, `standard`, `strong`). */
  animation?: TimeUpAnimation;
}

/**
 * Completion presentation: replaces the numerical countdown entirely.
 *
 * It is driven purely by the engine's `completed` status, so it appears the
 * moment the Rust completion timestamp is reached and disappears the moment the
 * engine leaves that state — there is no frontend timer behind it. All three
 * modes loop for as long as that state remains active.
 *
 * - `subtle`: gentle colour change without pulsing.
 * - `standard` (default): one soft pulse (~0.8s) repeated continuously.
 * - `strong`: three pulses with a red glow (~1.2s) repeated continuously.
 *
 * Reduced-motion OS preferences suppress pulsing/glow and apply a quiet
 * colour presentation instead.
 */
export function TimeIsUp({ className, style, animation = "standard" }: TimeIsUpProps) {
  const prefersReducedMotion = useReducedMotion();
  const baseClass = cn(
    "font-mono tabnum leading-none font-semibold tracking-[0.06em]",
    className,
  );

  if (prefersReducedMotion) {
    return (
      <motion.span
        role="status"
        aria-label="Time is up"
        className={baseClass}
        style={{ color: TIME_UP_COLOR, ...style }}
        initial={REDUCED_INITIAL}
        animate={REDUCED_ANIMATE}
        transition={REDUCED_TRANSITION}
      >
        TIME IS UP
      </motion.span>
    );
  }

  if (animation === "subtle") {
    return (
      <motion.span
        role="status"
        aria-label="Time is up"
        className={baseClass}
        style={style}
        initial={SUBTLE_INITIAL}
        animate={SUBTLE_ANIMATE}
        transition={SUBTLE_TRANSITION}
      >
        TIME IS UP
      </motion.span>
    );
  }

  if (animation === "strong") {
    return (
      <motion.span
        role="status"
        aria-label="Time is up"
        className={baseClass}
        style={{ color: TIME_UP_COLOR, ...style }}
        initial={STRONG_INITIAL}
        animate={STRONG_ANIMATE}
        transition={STRONG_TRANSITION}
      >
        TIME IS UP
      </motion.span>
    );
  }

  return (
    <motion.span
      role="status"
      aria-label="Time is up"
      className={baseClass}
      style={{ color: TIME_UP_COLOR, ...style }}
      initial={STANDARD_INITIAL}
      animate={STANDARD_ANIMATE}
      transition={STANDARD_TRANSITION}
    >
      TIME IS UP
    </motion.span>
  );
}
