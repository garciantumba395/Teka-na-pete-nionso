"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";
import { PhotoPicker } from "./PhotoPicker";
import { parseMoneyInput } from "@/lib/money";
import { CONDITIONS, validateListing, type FieldErrors } from "@/lib/validation";
import type { Area, Category, Currency } from "@/lib/types";
import { useHydrated } from "./useHydrated";
import { useI18n } from "@/i18n/client";
import { categoryLabel } from "@/lib/categories";

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <span id={`${id}-hint`} className="hint">{hint}</span>}
      {error && <span id={`${id}-err`} className="error" role="alert">{error}</span>}
    </div>
  );
}

/** agent V : valeurs d'une annonce masquée à corriger ; le formulaire la renvoie alors en vérification au lieu d'en créer une. */
export interface SellFormEdit { itemId: string; title: string; description: string; categoryId: string; condition: string; sizeLabel: string; brand: string; price: string; currency: Currency; photos: string[] }

export function SellForm({ categories, areas, defaultAreaId, edit }: { categories: Category[]; areas: Area[]; defaultAreaId: string | null; edit?: SellFormEdit }) {
  const { t, locale } = useI18n();
  const hydrated = useHydrated();
  const router = useRouter();
  const [photos, setPhotos] = useState<string[]>(edit?.photos ?? []);
  const [title, setTitle] = useState(edit?.title ?? "");
  const [description, setDescription] = useState(edit?.description ?? "");
  const [categoryId, setCategoryId] = useState(edit?.categoryId ?? "");
  const [condition, setCondition] = useState(edit?.condition ?? "");
  const [sizeLabel, setSizeLabel] = useState(edit?.sizeLabel ?? "");
  const [brand, setBrand] = useState(edit?.brand ?? "");
  const [priceRaw, setPriceRaw] = useState(edit?.price ?? "");
  const [currency, setCurrency] = useState<Currency>(edit?.currency ?? "USD");
  const [areaId, setAreaId] = useState(defaultAreaId ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [prohibited, setProhibited] = useState(false); // agent E : refus « article interdit »

  const parents = categories.filter((c) => c.parentId === null);
  const err = (k: keyof FieldErrors) => errors[k];
  const aria = (k: keyof FieldErrors, id: string) => ({ "aria-invalid": err(k) ? true : undefined, "aria-describedby": err(k) ? `${id}-err` : `${id}-hint` });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    setProhibited(false);
    const priceMinor = parseMoneyInput(priceRaw, currency);
    const input = { title, description, categoryId, condition, sizeLabel, brand, priceMinor: priceMinor ?? NaN, currency, areaId: areaId || null, photos };
    const found = validateListing(input, categories);
    if (priceMinor === null && !found.priceMinor)
      found.priceMinor = currency === "CDF" ? t("sell.price_error_cdf") : t("sell.price_error_usd");
    setErrors(found);
    const first = (["photos", "title", "categoryId", "condition", "priceMinor"] as const).find((k) => found[k]);
    if (first) {
      document.getElementById(first === "photos" ? "photos-anchor" : first)?.focus();
      return;
    }
    setBusy(true);
    try {
      if (edit) { // agent V
        await api(`/items/${edit.itemId}/fix`, { body: input });
        router.push(`/items/${edit.itemId}`);
        router.refresh();
        return;
      }
      const draft = await api<{ item: { id: string } }>("/items", { body: input });
      await api(`/items/${draft.item.id}/publish`, { method: "POST", body: {} });
      router.push(`/items/${draft.item.id}`);
    } catch (e2) {
      if (e2 instanceof ApiError && e2.code === "UNAUTHENTICATED") {
        router.push(edit ? `/signin?next=/items/${edit.itemId}/edit` : "/signin?next=/sell");
        return;
      }
      if (e2 instanceof ApiError && e2.details) setErrors(e2.details as FieldErrors);
      setFormError(e2 instanceof ApiError ? e2.message : t("ui.error_unexpected"));
      if (e2 instanceof ApiError && e2.code === "PROHIBITED_ITEM") {
        setProhibited(true);
        // le refus désigne le champ (titre, description ou marque) : on y amène le focus une fois le message affiché
        const field = (["title", "description", "brand"] as const).find((k) => e2.details?.[k]);
        if (field) setTimeout(() => document.getElementById(field)?.focus(), 0);
      }
      setBusy(false);
    }
  }

  const errorCount = Object.keys(errors).length;

  return (
    <form className="stack-lg" onSubmit={submit} noValidate>
      <p className="hint" style={{ margin: 0 }}>{t("sell.before_publish")} <Link href="/legal/articles-interdits">{t("sell.forbidden_link")}</Link>.</p>
      {(formError || errorCount > 0) && (
        <div className="banner danger" role="alert">
          <div>
            <strong>{formError ?? t("sell.fix_fields")}</strong>{!prohibited && errorCount > 0 && t("sell.fields_to_check", { count: errorCount })}
            {prohibited && <> <Link href="/legal/articles-interdits">{t("sell.see_forbidden")}</Link></>}
          </div>
        </div>
      )}

      <div id="photos-anchor" tabIndex={-1}>
        <PhotoPicker photos={photos} onChange={setPhotos} error={err("photos")} />
      </div>

      <Field id="title" label={t("sell.field_title")} hint={t("sell.field_title_hint")} error={err("title")}>
        <input id="title" className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} {...aria("title", "title")} />
      </Field>

      <Field id="description" label={t("sell.field_description")} hint={t("sell.field_description_hint")} error={err("description")}>
        <textarea id="description" className="input" value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} {...aria("description", "description")} />
      </Field>

      <Field id="categoryId" label={t("sell.field_category")} error={err("categoryId")}>
        <select id="categoryId" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} {...aria("categoryId", "categoryId")}>
          <option value="">{t("sell.choose")}</option>
          {parents.map((p) => (
            <optgroup key={p.id} label={categoryLabel(p, locale)}>
              {categories.filter((c) => c.parentId === p.id && c.isSellable).map((c) => <option key={c.id} value={c.id}>{categoryLabel(c, locale)}</option>)}
            </optgroup>
          ))}
        </select>
      </Field>

      <Field id="condition" label={t("sell.field_condition")} error={err("condition")}>
        <select id="condition" className="input" value={condition} onChange={(e) => setCondition(e.target.value)} {...aria("condition", "condition")}>
          <option value="">{t("sell.choose")}</option>
          {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{t(`catalog.condition_${c.value}`)}</option>)}
        </select>
      </Field>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-12)" }}>
        <Field id="sizeLabel" label={t("sell.field_size")} error={err("sizeLabel")}>
          <input id="sizeLabel" className="input" value={sizeLabel} maxLength={20} onChange={(e) => setSizeLabel(e.target.value)} {...aria("sizeLabel", "sizeLabel")} />
        </Field>
        <Field id="brand" label={t("sell.field_brand")} error={err("brand")}>
          <input id="brand" className="input" value={brand} maxLength={40} onChange={(e) => setBrand(e.target.value)} {...aria("brand", "brand")} />
        </Field>
      </div>

      <div className="stack">
        <div className="field">
          <span id="currency-label" style={{ font: "600 var(--text-sm-size)/var(--text-sm-line) var(--font-sans)" }}>{t("sell.currency")}</span>
          <div className="segmented" role="group" aria-labelledby="currency-label">
            {(["USD", "CDF"] as Currency[]).map((c) => (
              <button key={c} type="button" aria-pressed={currency === c} onClick={() => setCurrency(c)}>{c === "USD" ? t("sell.currency_usd") : t("sell.currency_cdf")}</button>
            ))}
          </div>
        </div>
        <Field id="priceMinor" label={currency === "USD" ? t("sell.price_in_usd") : t("sell.price_in_cdf")} hint={currency === "USD" ? t("sell.price_hint_usd") : t("sell.price_hint_cdf")} error={err("priceMinor")}>
          <input id="priceMinor" className="input tnum" inputMode="decimal" value={priceRaw} onChange={(e) => setPriceRaw(e.target.value)} {...aria("priceMinor", "priceMinor")} />
        </Field>
      </div>

      <Field id="areaId" label={t("sell.field_area")} hint={t("sell.field_area_hint")} error={err("areaId")}>
        <select id="areaId" className="input" value={areaId} onChange={(e) => setAreaId(e.target.value)} aria-describedby="areaId-hint">
          <option value="">{t("sell.area_unspecified")}</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>

      <button className="btn btn-primary btn-lg" type="submit" disabled={busy || !hydrated} aria-busy={busy || undefined}>{edit ? t("sell.fix_submit") : t("sell.publish")}</button>
    </form>
  );
}
