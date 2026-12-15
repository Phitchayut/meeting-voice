"use client";

/* Small motion helpers (framer motion via "motion/react").
   Motion is used only where it tells something: a page or step appearing, a list growing, progress moving.
   Everyone who turns on "reduce motion" in their system gets no movement. */
import { motion, useReducedMotion, type Variants } from "motion/react";
import type { ReactNode } from "react";

const EASE = [0.16, 1, 0.3, 1] as const;

export function PageIn({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

const list: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: EASE } },
};

export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div variants={list} initial={reduce ? false : "hidden"} animate="show" className={className}>
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div variants={item} className={className}>
      {children}
    </motion.div>
  );
}

/** Wrapper for every page: same width and padding everywhere. */
export function PageBody({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <PageIn className={`mx-auto w-full ${wide ? "max-w-6xl" : "max-w-4xl"} px-4 py-6 sm:px-6 sm:py-8`}>{children}</PageIn>
  );
}

export function PageTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function MockTag() {
  return (
    <span className="ml-2 inline-flex rounded-md bg-brand/15 px-2 py-0.5 align-middle text-xs font-semibold text-orange-700">
      ข้อมูลตัวอย่าง
    </span>
  );
}
