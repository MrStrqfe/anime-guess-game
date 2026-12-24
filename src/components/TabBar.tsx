import { useRef, type KeyboardEvent } from "react";

interface TabBarProps<Id extends string> {
  tabs: { id: Id; label: string }[];
  value: NoInfer<Id>;
  onChange(id: NoInfer<Id>): void;
  label: string; // names the group for screen readers
  panelId: string; // tabs get the id `${panelId}-${tab id}`
}

// A pill-shaped row of tabs. Left and right arrows move between them.
export default function TabBar<Id extends string>({ tabs, value, onChange, label, panelId }: TabBarProps<Id>) {
  const buttonsRef = useRef<Partial<Record<Id, HTMLButtonElement | null>>>({});

  function handleKey(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = tabs.findIndex(({ id }) => id === value);
    const next = tabs[(index + step + tabs.length) % tabs.length].id;
    onChange(next);
    buttonsRef.current[next]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex bg-fill border border-line-soft rounded-[980px] p-0.5"
      onKeyDown={handleKey}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          ref={(button) => {
            buttonsRef.current[tab.id] = button;
          }}
          type="button"
          role="tab"
          id={`${panelId}-${tab.id}`}
          aria-controls={panelId}
          aria-selected={value === tab.id}
          tabIndex={value === tab.id ? 0 : -1}
          className={`px-[clamp(8px,3.6vw,14px)] py-1 whitespace-nowrap rounded-[980px] border-none font-body text-[13px] tracking-[-0.01em] cursor-pointer transition-[background-color,color] duration-[250ms] ${
            value === tab.id ? "bg-fill-selected text-light font-medium" : "bg-transparent text-dim"
          }`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
