import type { Health } from "./api.js";
import {
  type Option,
  type Session,
  type Step,
  type Trait,
  chosenOption,
  drivers,
} from "./model.js";

export interface ForkState {
  session: Session;
  busy: string | null;
  error: string | null;
  health: Health | null;
}

export interface ForkIntents {
  onRead(profile: string): void;
  onBranch(profile: string, prompt: string): void;
  onWeight(traitId: string, weight: number): void;
  onChoose(stepId: string, optionId: string): void;
  onContext(stepId: string, value: string): void;
  onWeigh(stepId: string): void;
  onBack(): void;
  onReset(): void;
  onCopy(): void;
}

const IDEAS = [
  "Three days off, 200 dollars, a deadline I keep dodging.",
  "Two offers on the table and neither is obviously right.",
  "Do I move in with my partner this year?",
];

const BEES_KEY = "fork.bees";
const BEE_COUNT = 4;
const BEE_SIZE = 26;

const BEE_MARKUP = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <ellipse cx="9" cy="8.5" rx="5.2" ry="3.4" fill="#FEF3E2" fill-opacity=".4" transform="rotate(-24 9 8.5)"/>
  <ellipse cx="15" cy="8.5" rx="5.2" ry="3.4" fill="#FEF3E2" fill-opacity=".4" transform="rotate(24 15 8.5)"/>
  <ellipse cx="12" cy="13.4" rx="5.9" ry="7.4" fill="#F4AE52"/>
  <path d="M6.7 10.4h10.6M6.3 13.4h11.4M7.1 16.2h9.8" stroke="#2A1A0E" stroke-width="1.25" stroke-linecap="round"/>
  <circle cx="12" cy="6.5" r="1.7" fill="#2A1A0E"/>
</svg>`;

const HEX_MARKUP = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
  <path d="M6.8 2.6h10.4L22 12l-4.8 9.4H6.8L2 12z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
</svg>`;

const pct = (value: number): string => `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string | null,
  text?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function button(label: string, className: string): HTMLButtonElement {
  const node = el("button", className, label);
  node.type = "button";
  return node;
}

function icon(markup: string, className: string): HTMLElement {
  const span = el("span", className);
  span.innerHTML = markup;
  return span;
}

interface Bee {
  node: HTMLElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  tilt: number;
}

function createBeeField(): { setEnabled(on: boolean): void } {
  const layer = el("div", "bees");
  layer.setAttribute("aria-hidden", "true");
  layer.hidden = true;

  const bees: Bee[] = [];
  let raf = 0;
  let last = 0;
  let running = false;

  function seed(): void {
    if (bees.length) return;
    for (let i = 0; i < BEE_COUNT; i += 1) {
      const size = BEE_SIZE + (i % 2) * 6;
      const node = icon(BEE_MARKUP, "bee");
      node.style.width = `${size}px`;
      node.style.height = `${size}px`;
      node.style.opacity = String(0.4 + (i % 2) * 0.16);
      layer.append(node);
      bees.push({
        node,
        x: Math.random() * Math.max(1, window.innerWidth - size - 40),
        y: Math.random() * Math.max(1, window.innerHeight - size - 40),
        vx: 18 + Math.random() * 34,
        vy: 12 + Math.random() * 26,
        phase: Math.random() * Math.PI * 2,
        tilt: Math.random() * 12 - 6,
      });
    }
    document.body.append(layer);
  }

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const maxX = Math.max(0, window.innerWidth - BEE_SIZE - 8);
    const maxY = Math.max(0, window.innerHeight - BEE_SIZE - 8);
    for (const bee of bees) {
      bee.phase += dt * 2.2;
      bee.x += (bee.vx + Math.sin(bee.phase) * 22) * dt;
      bee.y += (bee.vy + Math.cos(bee.phase * 0.8) * 20) * dt;
      if (bee.x < 0) {
        bee.x = 0;
        bee.vx = Math.abs(bee.vx);
      } else if (bee.x > maxX) {
        bee.x = maxX;
        bee.vx = -Math.abs(bee.vx);
      }
      if (bee.y < 0) {
        bee.y = 0;
        bee.vy = Math.abs(bee.vy);
      } else if (bee.y > maxY) {
        bee.y = maxY;
        bee.vy = -Math.abs(bee.vy);
      }
      const angle = bee.tilt + Math.sin(bee.phase) * 14;
      bee.node.style.transform = `translate3d(${bee.x.toFixed(1)}px, ${bee.y.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg)`;
    }
    raf = requestAnimationFrame(frame);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
    } else if (running) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  });

  return {
    setEnabled(on: boolean): void {
      if (on && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        seed();
        layer.hidden = false;
        if (!running) {
          running = true;
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      } else {
        running = false;
        cancelAnimationFrame(raf);
        layer.hidden = true;
      }
    },
  };
}

export function mountFork(
  root: HTMLElement,
  initial: ForkState,
  intents: ForkIntents,
): { update(next: ForkState): void } {
  let state = initial;
  const drafts = { profile: initial.session.profile, prompt: "" };
  const contextDrafts = new Map<string, string>();
  const bees = createBeeField();
  let beesOn = false;
  let selectedTrait: string | null = null;

  try {
    beesOn = localStorage.getItem(BEES_KEY) !== "off";
  } catch {
    beesOn = true;
  }

  function activeTrait(): Trait | null {
    return state.session.traits.find((trait) => trait.id === selectedTrait) ?? state.session.traits[0] ?? null;
  }

  function applyBees(): void {
    bees.setEnabled(beesOn);
    const toggle = root.querySelector<HTMLButtonElement>("[data-bees]");
    if (toggle) {
      toggle.setAttribute("aria-pressed", String(beesOn));
      toggle.textContent = beesOn ? "bees on" : "bees off";
    }
  }

  function render(): void {
    const active = document.activeElement;
    const focusKey = active instanceof HTMLElement ? active.dataset["focus"] : undefined;
    const caret =
      active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement
        ? active.selectionStart
        : null;

    root.replaceChildren();
    const app = el("div", "app");
    app.append(masthead(), setup(), history(), stage(), base());
    root.append(app);

    if (focusKey) {
      const target = root.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focusKey)}"]`);
      target?.focus();
      if (target instanceof HTMLTextAreaElement && caret !== null) {
        target.setSelectionRange(caret, caret);
      }
    }
    applyBees();
  }

  function masthead(): HTMLElement {
    const top = el("header", "top");
    const brand = el("div", "brand");
    brand.append(icon(HEX_MARKUP, "brand-mark"));
    const title = el("div", "brand-text");
    title.append(el("h1", "brand-name", "Fork"));
    title.append(el("p", "brand-tag", "weights from your words · jev picks the branch"));
    brand.append(title);
    top.append(brand);

    const tools = el("div", "top-tools");
    tools.append(statusPill());

    const beesToggle = button(beesOn ? "bees on" : "bees off", "bees-toggle");
    beesToggle.dataset["bees"] = "";
    beesToggle.setAttribute("aria-pressed", String(beesOn));
    beesToggle.title = "Turn the wandering bees on or off";
    beesToggle.addEventListener("click", () => {
      beesOn = !beesOn;
      try {
        localStorage.setItem(BEES_KEY, beesOn ? "on" : "off");
      } catch {
        /* storage can be blocked; the toggle still works for this page */
      }
      applyBees();
    });
    tools.append(beesToggle);

    const reset = button("start over", "quiet");
    reset.addEventListener("click", () => {
      if (window.confirm("Wipe the description, the weights and every branch?")) intents.onReset();
    });
    tools.append(reset);
    top.append(tools);
    return top;
  }

  function statusPill(): HTMLElement {
    const pill = el("span", "status");
    if (!state.health) {
      pill.classList.add("status-wait");
      pill.textContent = "checking";
    } else if (!state.health.key) {
      pill.classList.add("status-bad");
      pill.textContent = "no api key";
      pill.title = "Set OPENCODE_GO_API_KEY in the environment, ./.env or ~/.hermes/.env";
    } else if (!state.health.ok) {
      pill.classList.add("status-bad");
      pill.textContent = "server down";
    } else {
      pill.classList.add("status-ok");
      pill.textContent = `jev ${state.health.judge}`;
    }
    return pill;
  }

  /** About + fork above the flower, then the weight comb. */
  function setup(): HTMLElement {
    const section = el("section", "setup");
    const fields = el("div", "setup-fields");

    const profileField = el("label", "setup-field");
    profileField.append(el("span", "cell-label", "about you"));
    const profile = el("textarea", "profile-input");
    profile.rows = 4;
    profile.dataset["focus"] = "profile";
    profile.value = drafts.profile;
    profile.placeholder =
      "What you are like and what you are protecting: money, time, mood, obligations, what you keep saying yes to and regretting.";
    profile.addEventListener("input", () => {
      drafts.profile = profile.value;
    });
    profileField.append(profile);
    const read = button(state.busy === "reading you" ? "reading…" : "turn into maths", "turn");
    read.disabled = Boolean(state.busy);
    read.addEventListener("click", () => intents.onRead(drafts.profile));
    profileField.append(read);

    const forkField = el("label", "setup-field");
    forkField.append(el("span", "cell-label", "the fork"));
    const prompt = el("textarea", "prompt-input");
    prompt.rows = 4;
    prompt.dataset["focus"] = "prompt";
    prompt.value = drafts.prompt;
    prompt.placeholder = "Where are you right now, and what are you choosing between?";
    prompt.addEventListener("input", () => {
      drafts.prompt = prompt.value;
    });
    prompt.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        intents.onBranch(drafts.profile, drafts.prompt);
      }
    });
    forkField.append(prompt);

    const actions = el("div", "setup-actions");
    const go = button(state.busy && state.busy !== "reading you" ? `${state.busy}…` : "branch", "branch");
    go.disabled = Boolean(state.busy);
    go.addEventListener("click", () => intents.onBranch(drafts.profile, drafts.prompt));
    actions.append(go, el("span", "hint", "↵ to branch · shift+↵ for a new line"));
    forkField.append(actions);

    fields.append(profileField, forkField);
    section.append(fields);
    if (state.session.steps.length === 0) {
      section.append(el("p", "ideas-note", "or start from one of these forks:"), ideasRow());
    }
    section.append(weights());
    return section;
  }

  function weights(): HTMLElement {
    const strip = el("div", "weights");
    const comb = el("div", "weight-comb");

    if (state.session.traits.length === 0) {
      comb.append(el("p", "weight-empty", "no weights yet — write the paragraph and turn it into maths"));
    }
    for (const trait of state.session.traits) {
      const selected = activeTrait()?.id === trait.id;
      const cell = el("button", selected ? "weight-hex is-selected" : "weight-hex");
      cell.type = "button";
      cell.disabled = Boolean(state.busy);
      cell.setAttribute("aria-pressed", String(selected));
      cell.title = trait.why || trait.label;
      cell.addEventListener("click", () => {
        selectedTrait = trait.id;
        render();
      });

      const face = el("span", "weight-face");
      const fill = el("span", "weight-fill");
      fill.style.height = `${Math.round(clamp01(trait.weight) * 100)}%`;
      face.append(fill, el("span", "weight-label", trait.label), el("span", "weight-value", trait.weight.toFixed(2)));
      cell.append(face);
      comb.append(cell);
    }
    strip.append(comb);

    const active = activeTrait();
    if (active) {
      const bar = el("div", "weight-bar");
      bar.append(el("span", "weight-bar-label", active.label));
      const range = el("input", "trait-range");
      range.type = "range";
      range.min = "0";
      range.max = "1";
      range.step = "0.05";
      range.value = String(active.weight);
      range.disabled = Boolean(state.busy);
      range.setAttribute("aria-label", `Weight for ${active.label}`);
      const value = el("span", "weight-bar-value", active.weight.toFixed(2));
      range.addEventListener("input", () => {
        value.textContent = Number(range.value).toFixed(2);
      });
      range.addEventListener("change", () => intents.onWeight(active.id, Number(range.value)));
      bar.append(range, value);
      strip.append(bar);
    }
    return strip;
  }

  /** Everything except the newest step collapses into a line. */
  function history(): HTMLElement {
    const list = el("ol", "history");
    const steps = state.session.steps.slice(0, -1);
    for (const [index, step] of steps.entries()) {
      const chosen = chosenOption(step);
      const row = el("li", "history-row");
      row.append(el("span", "history-no", String(index + 1).padStart(2, "0")));
      row.append(el("span", "history-prompt", step.prompt || "continuing"));
      if (chosen) {
        const chip = el("span", "history-choice");
        chip.append(el("span", "history-arrow", "→"));
        chip.append(document.createTextNode(chosen.title));
        if (step.jev) {
          const p = step.jev.probabilities[chosen.id] ?? 0;
          chip.append(el("span", "history-pct", pct(p)));
        }
        row.append(chip);
      }
      list.append(row);
    }
    return list;
  }

  /** The flower: six choice hexes around the verdict. */
  function stage(): HTMLElement {
    const section = el("section", "stage");
    const step = state.session.steps[state.session.steps.length - 1] ?? null;
    const flower = el("div", "flower");

    if (!step) {
      const cell = el("div", "hex center");
      cell.append(hexEdge(centerFace(null, null)));
      flower.append(cell);
      for (let i = 1; i <= 6; i += 1) {
        const slot = el("div", `hex slot slot-${i} is-empty`);
        slot.append(hexEdge(el("span", "hex-face")));
        flower.append(slot);
      }
      section.append(flower, el("p", "stage-hint", "write a fork above and branch: six cells will grow around it"));
      return section;
    }

    const chosen = chosenOption(step);
    const options = step.options.slice(0, 6);
    for (const [index, option] of options.entries()) {
      const slot = el("div", `slot slot-${index + 1}`);
      slot.append(optionHex(step, option, chosen));
      flower.append(slot);
    }
    for (let i = options.length + 1; i <= 6; i += 1) {
      const slot = el("div", `hex slot slot-${i} is-empty`);
      slot.append(hexEdge(el("span", "hex-face")));
      flower.append(slot);
    }

    const center = el("div", "hex center");
    center.append(hexEdge(centerFace(step, chosen)));
    flower.append(center);
    section.append(flower);

    if (step.jevError && !chosen) {
      section.append(el("p", "jev-error", `jev did not answer: ${step.jevError}`));
    }
    if (!chosen) {
      const under = el("div", "stage-under");
      const again = button("ask jev again", "link");
      again.disabled = Boolean(state.busy);
      again.addEventListener("click", () => intents.onWeigh(step.id));
      under.append(again);
      section.append(under);
    }
    section.append(contextDrawer(step));
    return section;
  }

  function hexEdge(face: HTMLElement): HTMLElement {
    const edge = el("span", "hex-edge");
    edge.append(face);
    return edge;
  }

  function centerFace(step: Step | null, chosen: Option | null): HTMLElement {
    const face = el("span", "hex-face center-face");
    if (!step) {
      face.append(el("span", "center-tag", "the hive"));
      face.append(el("span", "center-title", "no fork yet"));
      face.append(el("span", "center-meta", "branch to grow cells"));
      return face;
    }
    if (!step.jev) {
      face.append(el("span", "center-tag", "jev"));
      face.append(el("span", "center-title", step.jevError ? "did not answer" : "weighing…"));
      if (step.jevError) face.append(el("span", "center-meta", "the fill is your maths alone"));
      return face;
    }

    const pick = step.options.find((option) => option.id === step.jev?.choice) ?? null;
    const probability = step.jev.probabilities[step.jev.choice] ?? 0;
    const confidence = step.jev.confidence;
    const word = confidence >= 0.65 ? "clear" : confidence >= 0.4 ? "leaning" : "close";

    if (chosen) {
      const agreed = step.jev.choice === chosen.id;
      face.append(el("span", "center-tag", agreed ? "jev agreed" : "jev disagreed"));
      face.append(el("span", "center-title", chosen.title));
      face.append(el("span", "center-pct", pct(step.jev.probabilities[chosen.id] ?? 0)));
      face.append(el("span", "center-meta", agreed ? "this is the branch you took" : `jev wanted ${pick ? pick.title : "another"}`));
      return face;
    }

    face.append(el("span", "center-tag", "jev picks"));
    face.append(el("span", "center-title", pick ? pick.title : step.jev.choice));
    face.append(el("span", "center-pct", pct(probability)));
    face.append(el("span", "center-meta", `${word} · conf ${confidence.toFixed(2)}`));
    return face;
  }

  function optionHex(step: Step, option: Option, chosen: Option | null): HTMLElement {
    const isChosen = chosen?.id === option.id;
    const isPick = step.jev?.choice === option.id;
    const probability = step.jev ? step.jev.probabilities[option.id] ?? 0 : null;
    const live = !chosen;

    const cell = live ? el("button", "hex option") : el("div", "hex option");
    if (cell instanceof HTMLButtonElement) {
      cell.type = "button";
      cell.disabled = Boolean(state.busy);
    }
    cell.classList.toggle("is-chosen", isChosen);
    cell.classList.toggle("is-pick", isPick);
    cell.classList.toggle("is-dim", Boolean(chosen) && !isChosen);
    cell.dataset["opt"] = option.id;

    const pulled = drivers(option, state.session.traits);
    cell.title = `${option.title} — ${option.detail}${pulled.length ? `\npulled by ${pulled.join(" · ")}` : ""}`;

    const face = el("span", "hex-face");
    const fill = el("span", "hex-fill");
    fill.style.height = `${Math.round(clamp01(option.share) * 100)}%`;
    face.append(fill, el("span", "hex-title", option.title), el("span", "hex-detail", option.detail));

    const meters = el("span", "hex-meters");
    meters.append(el("span", "meter", `fit ${pct(option.share)}`));
    meters.append(el("span", "meter meter-jev", probability === null ? "jev —" : `jev ${pct(probability)}`));
    face.append(meters);


    cell.append(hexEdge(face));
    if (cell instanceof HTMLButtonElement) {
      cell.addEventListener("click", () => intents.onChoose(step.id, option.id));
    }
    return cell;
  }

  function contextDrawer(step: Step): HTMLElement {
    const details = el("details", "context");
    details.append(el("summary", null, "hidden context"));
    const area = el("textarea", "context-input");
    area.rows = 3;
    area.dataset["focus"] = `context:${step.id}`;
    area.value = contextDrafts.get(step.id) ?? step.context;
    area.addEventListener("input", () => contextDrafts.set(step.id, area.value));
    area.addEventListener("change", () => intents.onContext(step.id, area.value));
    details.append(area);
    return details;
  }

  function base(): HTMLElement {
    const foot = el("footer", "base");
    foot.append(
      el(
        "p",
        "base-note",
        "The honey fill in a cell is how your weights score that branch; the lit centre is Jev's call. When they disagree, that gap is the decision.",
      ),
    );
    const row = el("div", "base-row");
    const back = button("back one step", "link");
    back.disabled = state.session.steps.length === 0 || Boolean(state.busy);
    back.addEventListener("click", () => intents.onBack());
    const copy = button("copy path", "link");
    copy.disabled = !state.session.steps.some((step) => step.chosenId);
    copy.addEventListener("click", () => intents.onCopy());
    row.append(back, copy);
    foot.append(row);
    return foot;
  }

  function ideasRow(): HTMLElement {
    const row = el("div", "ideas-row");
    for (const idea of IDEAS) {
      const chip = button(idea, "chip");
      chip.addEventListener("click", () => {
        drafts.prompt = idea;
        render();
        root.querySelector<HTMLElement>('[data-focus="prompt"]')?.focus();
      });
      row.append(chip);
    }
    return row;
  }

  render();

  return {
    update(next: ForkState): void {
      const profileWasEmpty = drafts.profile === "";
      const addedStep = next.session.steps.length > state.session.steps.length;
      state = next;
      if (profileWasEmpty && next.session.profile) drafts.profile = next.session.profile;
      if (addedStep) drafts.prompt = "";
      render();
      if (addedStep) {
        root.querySelector(".stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
  };
}
