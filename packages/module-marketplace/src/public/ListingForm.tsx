'use client'

import React, { useActionState, useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { withLocalePrefix } from '@/core/i18n/path'
import type { AppLocale } from '@/core/i18n'
import { majorToMinor, minorToMajor } from '@/core/payments/money'
import {
  LISTING_CONDITIONS,
  LISTING_QUANTITY_MAX,
  listingFormCategoryOptions,
} from '../listing-rules'
import {
  createMarketplaceListingAction,
  updateMarketplaceListingAction,
  type MarketplaceMemberActionState,
} from '../actions'
import { ListingPhotosField } from './ListingPhotosField'

export type ListingFormCategory = {
  id: string
  title: string
  enabled: boolean
}

export type ListingFormValues = {
  id?: string
  title: string
  description: string
  condition: string
  priceMinor: number | null
  currency: string
  quantity: number
  categoryId: string
  areaLabel: string
  latitude: number | null
  longitude: number | null
  mediaIds: string[]
}

type Props = {
  locale: AppLocale | string
  mode: 'create' | 'edit'
  categories: ListingFormCategory[]
  photoCap: number
  initial: ListingFormValues
  /** ISO codes from Marketplace settings `availableCurrencies`. */
  availableCurrencies: string[]
  /**
   * Where to go after a successful save (no checkout).
   * Admin editors pass an `/admin/…` path so staff stay in admin.
   * Omit on public create/edit to return to the public listing detail.
   */
  successHref?: string
  /** Optional cancel link (admin Cancel → listings list). */
  cancelHref?: string
  /**
   * Photo bind UI. Public Sell / edit use member upload + library popup.
   * Admin staff editors pass `library` for the full MediaPicker modal.
   */
  photosPicker?: 'member' | 'library'
}

const initialState: MarketplaceMemberActionState = {}

export function ListingForm({
  locale,
  mode,
  categories,
  photoCap,
  initial,
  availableCurrencies,
  successHref,
  cancelHref,
  photosPicker = 'member',
}: Props) {
  const t = useTranslations('product:marketplace')
  const router = useRouter()
  const action = mode === 'create' ? createMarketplaceListingAction : updateMarketplaceListingAction
  const [state, formAction, pending] = useActionState(action, initialState)
  const [condition, setCondition] = useState(initial.condition || 'used')
  const [categoryId, setCategoryId] = useState(initial.categoryId || '')
  const [free, setFree] = useState(initial.priceMinor == null)
  const currencyOptions =
    availableCurrencies.length > 0 ? availableCurrencies : ['HUF']
  const initialCurrency =
    currencyOptions.includes(initial.currency) ? initial.currency : currencyOptions[0]!
  const [currency, setCurrency] = useState(initialCurrency)
  const [quantity, setQuantity] = useState(
    initial.quantity >= 1 ? Math.trunc(initial.quantity) : 1,
  )
  const [priceMajor, setPriceMajor] = useState(
    initial.priceMinor == null ? '' : String(minorToMajor(initial.priceMinor, initialCurrency)),
  )

  useNotifySavedOnOk(state)

  useEffect(() => {
    if (!state.ok) return
    if (state.checkoutPath) {
      router.push(state.checkoutPath)
      router.refresh()
      return
    }
    if (state.id) {
      const next =
        successHref ||
        withLocalePrefix(`/marketplace/${state.id}`, locale as AppLocale)
      router.push(next)
      router.refresh()
    }
  }, [state.ok, state.id, state.checkoutPath, locale, router, successHref])

  const enabledCategories = listingFormCategoryOptions(categories, initial.categoryId)
  const noCategories = enabledCategories.length === 0
  const priceMinorValue =
    free || priceMajor.trim() === ''
      ? ''
      : (() => {
          const major = Number(priceMajor)
          if (!Number.isFinite(major)) return ''
          const minor = majorToMinor(major, currency)
          return minor == null ? '' : String(minor)
        })()

  return (
    <form action={formAction} className="sf-marketplace-listing-form">
      {mode === 'edit' && initial.id ? (
        <input type="hidden" name="id" value={initial.id} />
      ) : null}

      <div className="sf-marketplace-listing-form-main">
        <label className="settings-field">
          <span>{t('fieldTitle')}</span>
          <input
            name="title"
            type="text"
            required
            maxLength={200}
            defaultValue={initial.title}
            disabled={pending}
          />
        </label>

        <div className="sf-marketplace-listing-form-row">
          <label className="settings-field">
            <span>{t('fieldCategory')}</span>
            {noCategories ? (
              <p className="sf-marketplace-no-categories" role="status">
                {t('noCategoriesYet')}
              </p>
            ) : (
              <select
                name="categoryId"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
                disabled={pending}
              >
                <option value="">{t('selectCategory')}</option>
                {enabledCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                    {!c.enabled ? t('categoryDisabledSuffix') : ''}
                  </option>
                ))}
              </select>
            )}
          </label>

          <label className="settings-field">
            <span>{t('fieldCondition')}</span>
            <select
              name="condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              disabled={pending}
            >
              {LISTING_CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c === 'new'
                    ? t('conditionNew')
                    : c === 'refurbished'
                      ? t('conditionRefurbished')
                      : t('conditionUsed')}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="sf-marketplace-listing-form-row">
          <label className="settings-field">
            <span>{t('fieldQuantity')}</span>
            <input
              type="number"
              name="quantity"
              min={1}
              max={LISTING_QUANTITY_MAX}
              step={1}
              value={quantity}
              onChange={(e) => {
                const next = Number(e.target.value)
                if (!Number.isFinite(next) || next < 1) {
                  setQuantity(1)
                  return
                }
                setQuantity(Math.min(LISTING_QUANTITY_MAX, Math.trunc(next)))
              }}
              disabled={pending}
              inputMode="numeric"
            />
          </label>
        </div>

        <div className="sf-marketplace-listing-form-row sf-marketplace-listing-price-row">
          <label className="settings-field settings-flag">
            <span>
              <input
                type="checkbox"
                name="free"
                value="1"
                checked={free}
                onChange={(e) => setFree(e.target.checked)}
                disabled={pending}
              />{' '}
              {t('fieldFree')}
            </span>
          </label>

          {!free ? (
            <>
              <label className="settings-field">
                <span>{t('fieldPrice')}</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={priceMajor}
                  onChange={(e) => setPriceMajor(e.target.value)}
                  disabled={pending}
                  inputMode="decimal"
                />
                <input type="hidden" name="priceMinor" value={priceMinorValue} />
              </label>
              <label className="settings-field">
                <span>{t('fieldCurrency')}</span>
                <select
                  name="currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  disabled={pending}
                >
                  {currencyOptions.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
              </label>
            </>
          ) : (
            <>
              <input type="hidden" name="priceMinor" value="" />
              <input type="hidden" name="currency" value={currency} />
            </>
          )}
        </div>

        <label className="settings-field">
          <span>{t('fieldDescription')}</span>
          <textarea
            name="description"
            rows={5}
            maxLength={8000}
            defaultValue={initial.description}
            disabled={pending}
          />
        </label>

        <ListingPhotosField
          initialIds={initial.mediaIds}
          photoCap={photoCap}
          disabled={pending}
          picker={photosPicker}
        />

        <label className="settings-field">
          <span>{t('fieldArea')}</span>
          <input
            name="areaLabel"
            type="text"
            maxLength={200}
            defaultValue={initial.areaLabel}
            placeholder={t('areaPlaceholder')}
            disabled={pending}
          />
        </label>

        <details className="sf-marketplace-distance-disclosure">
          <summary>{t('distanceOptional')}</summary>
          <p className="settings-hint">{t('distanceHint')}</p>
          <div className="sf-marketplace-listing-form-row">
            <label className="settings-field">
              <span>{t('fieldLatitude')}</span>
              <input
                name="latitude"
                type="number"
                step="any"
                defaultValue={initial.latitude ?? ''}
                disabled={pending}
              />
            </label>
            <label className="settings-field">
              <span>{t('fieldLongitude')}</span>
              <input
                name="longitude"
                type="number"
                step="any"
                defaultValue={initial.longitude ?? ''}
                disabled={pending}
              />
            </label>
          </div>
        </details>

        {state.error ? (
          <p className="admin-inline-error" role="alert">
            {state.error}
          </p>
        ) : null}
        {state.ok && state.message ? (
          <p className="admin-inline-ok" role="status">
            {state.message}
          </p>
        ) : null}

        <div className="sf-marketplace-listing-form-actions page-settings-actions">
          {cancelHref ? (
            <Link href={cancelHref} className="gantry-toolbar-btn gantry-toolbar-btn-muted">
              {t('cancel')}
            </Link>
          ) : null}
          <button
            type="submit"
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={pending || noCategories}
          >
            {pending
              ? mode === 'create'
                ? t('publishing')
                : t('savingChanges')
              : mode === 'create'
                ? t('publishListing')
                : t('saveChanges')}
          </button>
        </div>
      </div>
    </form>
  )
}
