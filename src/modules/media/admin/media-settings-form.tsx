'use client'

import React, { useActionState, useEffect, useState } from 'react'

import {
  saveMediaPipelineSettingsAction,
  type MediaActionState,
} from '@/core/media/actions'
import {
  bootMediaDerivativeSizes,
  mediaDerivativeSizeDrift,
} from '@/core/media/library-query'
import {
  MEDIA_PIPELINE_MAX_EDGE_MAX,
  MEDIA_PIPELINE_MAX_EDGE_MIN,
  MEDIA_PIPELINE_QUALITY_MAX,
  MEDIA_PIPELINE_QUALITY_MIN,
  type MediaEncodeGroupMode,
  type MediaPipelineRules,
} from '@/core/media/pipeline'
import {
  VIDEO_AUDIO_BITRATE_KBPS_MAX,
  VIDEO_AUDIO_BITRATE_KBPS_MIN,
  VIDEO_BITRATE_KBPS_MAX,
  VIDEO_BITRATE_KBPS_MIN,
  VIDEO_CRF_MAX,
  VIDEO_CRF_MIN,
  VIDEO_DURATION_SEC_MAX,
  VIDEO_DURATION_SEC_MIN,
  VIDEO_MAX_HEIGHT_MAX,
  VIDEO_MAX_HEIGHT_MIN,
  VIDEO_UPLOAD_MIB_MAX,
  VIDEO_UPLOAD_MIB_MIN,
  videoUploadBytesToMiB,
} from '@/core/media/video-pipeline'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { useAutosaveForm } from '@/app/(frontend)/admin/use-autosave-form'

const initialState: MediaActionState = {}

export type MediaSettingsGroupOption = {
  id: string
  label: string
  depth: number
}

function modeFor(
  map: Record<string, MediaEncodeGroupMode>,
  groupId: string,
): MediaEncodeGroupMode {
  return map[groupId] === 'choose' ? 'choose' : 'force'
}

export function MediaSettingsForm({
  rules,
  groups,
}: {
  rules: MediaPipelineRules
  groups: MediaSettingsGroupOption[]
}) {
  const [state, formAction, pending] = useActionState(
    saveMediaPipelineSettingsAction,
    initialState,
  )
  useNotifySavedOnOk(state, { toastErrors: true })
  const { formRef, textAutosaveProps, discreteAutosaveProps } = useAutosaveForm()

  const [videoAdminMaxUploadMiB, setVideoAdminMaxUploadMiB] = useState(
    String(videoUploadBytesToMiB(rules.video.adminMaxUploadBytes)),
  )
  const [videoAdminMaxDurationSec, setVideoAdminMaxDurationSec] = useState(
    String(rules.video.adminMaxDurationSec),
  )
  const [videoMemberMaxUploadMiB, setVideoMemberMaxUploadMiB] = useState(
    String(videoUploadBytesToMiB(rules.video.memberMaxUploadBytes)),
  )
  const [videoMemberMaxDurationSec, setVideoMemberMaxDurationSec] = useState(
    String(rules.video.memberMaxDurationSec),
  )
  const [videoMaxHeight, setVideoMaxHeight] = useState(String(rules.video.maxHeight))
  const [videoCrf, setVideoCrf] = useState(String(rules.video.crf))
  const [videoBitrateKbps, setVideoBitrateKbps] = useState(String(rules.video.videoBitrateKbps))
  const [videoAudioBitrateKbps, setVideoAudioBitrateKbps] = useState(
    String(rules.video.audioBitrateKbps),
  )
  useEffect(() => {
    setVideoAdminMaxUploadMiB(String(videoUploadBytesToMiB(rules.video.adminMaxUploadBytes)))
  }, [rules.video.adminMaxUploadBytes])
  useEffect(() => {
    setVideoAdminMaxDurationSec(String(rules.video.adminMaxDurationSec))
  }, [rules.video.adminMaxDurationSec])
  useEffect(() => {
    setVideoMemberMaxUploadMiB(String(videoUploadBytesToMiB(rules.video.memberMaxUploadBytes)))
  }, [rules.video.memberMaxUploadBytes])
  useEffect(() => {
    setVideoMemberMaxDurationSec(String(rules.video.memberMaxDurationSec))
  }, [rules.video.memberMaxDurationSec])
  useEffect(() => {
    setVideoMaxHeight(String(rules.video.maxHeight))
  }, [rules.video.maxHeight])
  useEffect(() => {
    setVideoCrf(String(rules.video.crf))
  }, [rules.video.crf])
  useEffect(() => {
    setVideoBitrateKbps(String(rules.video.videoBitrateKbps))
  }, [rules.video.videoBitrateKbps])
  useEffect(() => {
    setVideoAudioBitrateKbps(String(rules.video.audioBitrateKbps))
  }, [rules.video.audioBitrateKbps])

  const boot = bootMediaDerivativeSizes()
  const drift = mediaDerivativeSizeDrift(rules.sizes, boot)

  return (
    <form ref={formRef} action={formAction} className="settings-form settings-form-wide">
      <div className="admin-settings-mosaic">
        <fieldset className="settings-fieldset">
          <legend>Original resize</legend>
          <p className="settings-hint">
            Cap longest edges on new uploads (no enlargement). Applies to Core library upload and
            Payload CMS Media uploads via the shared sharp pipeline.
          </p>
          <label className="settings-field">
            <span>Max width (px)</span>
            <input
              type="number"
              name="maxWidth"
              defaultValue={rules.maxWidth}
              min={MEDIA_PIPELINE_MAX_EDGE_MIN}
              max={MEDIA_PIPELINE_MAX_EDGE_MAX}
              step={1}
              disabled={pending}
              {...textAutosaveProps}
            />
          </label>
          <label className="settings-field">
            <span>Max height (px)</span>
            <input
              type="number"
              name="maxHeight"
              defaultValue={rules.maxHeight}
              min={MEDIA_PIPELINE_MAX_EDGE_MIN}
              max={MEDIA_PIPELINE_MAX_EDGE_MAX}
              step={1}
              disabled={pending}
              {...textAutosaveProps}
            />
          </label>
        </fieldset>

        <fieldset className="settings-fieldset">
          <legend>Encode quality</legend>
          <p className="settings-hint">
            WebP quality applies to photo originals (decode on) and WebP re-encodes. JPEG quality
            applies when a logo stays JPEG or when decode is turned off for a JPEG upload.
          </p>
          <label className="settings-field">
            <span>JPEG quality</span>
            <input
              type="number"
              name="jpegQuality"
              defaultValue={rules.jpegQuality}
              min={MEDIA_PIPELINE_QUALITY_MIN}
              max={MEDIA_PIPELINE_QUALITY_MAX}
              step={1}
              disabled={pending}
              {...textAutosaveProps}
            />
          </label>
          <label className="settings-field">
            <span>WebP quality</span>
            <input
              type="number"
              name="webpQuality"
              defaultValue={rules.webpQuality}
              min={MEDIA_PIPELINE_QUALITY_MIN}
              max={MEDIA_PIPELINE_QUALITY_MAX}
              step={1}
              disabled={pending}
              {...textAutosaveProps}
            />
          </label>
        </fieldset>

        <fieldset className="settings-fieldset">
          <legend>Derivative sizes</legend>
          <p className="settings-hint">
            Target widths for thumbnail / card / large WebP derivatives (saved in{' '}
            <code>sf_media_settings</code>). Payload <code>imageSizes</code> still compile from
            boot-time defaults — restart the app after changing these so new uploads pick up the
            synced edges. Existing files keep prior derivatives until re-uploaded.
          </p>
          <label className="settings-field">
            <span>Thumbnail edge (px)</span>
            <input
              type="number"
              name="sizeThumbnail"
              defaultValue={rules.sizes.thumbnail}
              min={MEDIA_PIPELINE_MAX_EDGE_MIN}
              max={MEDIA_PIPELINE_MAX_EDGE_MAX}
              step={1}
              disabled={pending}
              {...textAutosaveProps}
            />
          </label>
          <label className="settings-field">
            <span>Card width (px)</span>
            <input
              type="number"
              name="sizeCard"
              defaultValue={rules.sizes.card}
              min={MEDIA_PIPELINE_MAX_EDGE_MIN}
              max={MEDIA_PIPELINE_MAX_EDGE_MAX}
              step={1}
              disabled={pending}
              {...textAutosaveProps}
            />
          </label>
          <label className="settings-field">
            <span>Large width (px)</span>
            <input
              type="number"
              name="sizeLarge"
              defaultValue={rules.sizes.large}
              min={MEDIA_PIPELINE_MAX_EDGE_MIN}
              max={MEDIA_PIPELINE_MAX_EDGE_MAX}
              step={1}
              disabled={pending}
              {...textAutosaveProps}
            />
          </label>
          {drift.length ? (
            <p className="layout-muted" role="status">
              Drift vs boot Payload sizes:{' '}
              {drift.map((d) => `${d.key} ${d.boot}→${d.saved}`).join(', ')}. Restart required for
              new upload derivatives.
            </p>
          ) : (
            <p className="layout-muted" role="status">
              Saved sizes match boot Payload <code>imageSizes</code> (
              {boot.thumbnail}/{boot.card}/{boot.large}).
            </p>
          )}
        </fieldset>

        <fieldset className="settings-fieldset">
          <legend>PNG / logos</legend>
          <label className="settings-flag">
            <input
              type="checkbox"
              name="keepPngForLogos"
              defaultChecked={rules.keepPngForLogos}
              disabled={pending}
              {...discreteAutosaveProps}
            />
            <span>
              Keep PNG originals for logos
              <span className="settings-flag-desc">
                When purpose is Logo, PNG stays PNG (resize only) and JPEG stays JPEG. Photo PNG
                still converts to WebP when decode is on.
              </span>
            </span>
          </label>
        </fieldset>

        <fieldset className="settings-fieldset">
          <legend>Video caps</legend>
          <p className="settings-hint">
            Admin library and member uploads refuse a clip over these byte or duration caps.
            Standing defaults are 100 MiB / 180 seconds for the library and 50 MiB / 60 seconds
            for members. Decode uses max height, CRF quality, and optional bitrate caps.
            Video upload needs ffmpeg and ffprobe; this page shows whether that
            binary is ready.
          </p>
          <label className="settings-field">
            <span>Admin max size (MiB)</span>
            <input
              type="number"
              name="videoAdminMaxUploadMiB"
              value={videoAdminMaxUploadMiB}
              min={VIDEO_UPLOAD_MIB_MIN}
              max={VIDEO_UPLOAD_MIB_MAX}
              step={1}
              disabled={pending}
              onChange={(event) => {
                setVideoAdminMaxUploadMiB(event.target.value)
                textAutosaveProps.onChange()
              }}
              onBlur={textAutosaveProps.onBlur}
              onKeyDown={textAutosaveProps.onKeyDown}
            />
          </label>
          <label className="settings-field">
            <span>Admin max duration (seconds)</span>
            <input
              type="number"
              name="videoAdminMaxDurationSec"
              value={videoAdminMaxDurationSec}
              min={VIDEO_DURATION_SEC_MIN}
              max={VIDEO_DURATION_SEC_MAX}
              step={1}
              disabled={pending}
              onChange={(event) => {
                setVideoAdminMaxDurationSec(event.target.value)
                textAutosaveProps.onChange()
              }}
              onBlur={textAutosaveProps.onBlur}
              onKeyDown={textAutosaveProps.onKeyDown}
            />
          </label>
          <label className="settings-field">
            <span>Member max size (MiB)</span>
            <input
              type="number"
              name="videoMemberMaxUploadMiB"
              value={videoMemberMaxUploadMiB}
              min={VIDEO_UPLOAD_MIB_MIN}
              max={VIDEO_UPLOAD_MIB_MAX}
              step={1}
              disabled={pending}
              onChange={(event) => {
                setVideoMemberMaxUploadMiB(event.target.value)
                textAutosaveProps.onChange()
              }}
              onBlur={textAutosaveProps.onBlur}
              onKeyDown={textAutosaveProps.onKeyDown}
            />
          </label>
          <label className="settings-field">
            <span>Member max duration (seconds)</span>
            <input
              type="number"
              name="videoMemberMaxDurationSec"
              value={videoMemberMaxDurationSec}
              min={VIDEO_DURATION_SEC_MIN}
              max={VIDEO_DURATION_SEC_MAX}
              step={1}
              disabled={pending}
              onChange={(event) => {
                setVideoMemberMaxDurationSec(event.target.value)
                textAutosaveProps.onChange()
              }}
              onBlur={textAutosaveProps.onBlur}
              onKeyDown={textAutosaveProps.onKeyDown}
            />
          </label>
          <label className="settings-field">
            <span>Max height (px)</span>
            <input
              type="number"
              name="videoMaxHeight"
              value={videoMaxHeight}
              min={VIDEO_MAX_HEIGHT_MIN}
              max={VIDEO_MAX_HEIGHT_MAX}
              step={1}
              disabled={pending}
              onChange={(event) => {
                setVideoMaxHeight(event.target.value)
                textAutosaveProps.onChange()
              }}
              onBlur={textAutosaveProps.onBlur}
              onKeyDown={textAutosaveProps.onKeyDown}
            />
            <span className="settings-hint">
              Delivery resolution. Taller clips scale down. Default 1080.
            </span>
          </label>
          <label className="settings-field">
            <span>Quality (CRF)</span>
            <input
              type="number"
              name="videoCrf"
              value={videoCrf}
              min={VIDEO_CRF_MIN}
              max={VIDEO_CRF_MAX}
              step={1}
              disabled={pending}
              onChange={(event) => {
                setVideoCrf(event.target.value)
                textAutosaveProps.onChange()
              }}
              onBlur={textAutosaveProps.onBlur}
              onKeyDown={textAutosaveProps.onKeyDown}
            />
            <span className="settings-hint">
              Lower is higher quality. Default 23. Range 16–36.
            </span>
          </label>
          <label className="settings-field">
            <span>Video bitrate cap (kbps)</span>
            <input
              type="number"
              name="videoBitrateKbps"
              value={videoBitrateKbps}
              min={VIDEO_BITRATE_KBPS_MIN}
              max={VIDEO_BITRATE_KBPS_MAX}
              step={1}
              disabled={pending}
              onChange={(event) => {
                setVideoBitrateKbps(event.target.value)
                textAutosaveProps.onChange()
              }}
              onBlur={textAutosaveProps.onBlur}
              onKeyDown={textAutosaveProps.onKeyDown}
            />
            <span className="settings-hint">
              0 keeps CRF-only encode. A positive value caps the video bitrate.
            </span>
          </label>
          <label className="settings-field">
            <span>Audio bitrate (kbps)</span>
            <input
              type="number"
              name="videoAudioBitrateKbps"
              value={videoAudioBitrateKbps}
              min={VIDEO_AUDIO_BITRATE_KBPS_MIN}
              max={VIDEO_AUDIO_BITRATE_KBPS_MAX}
              step={1}
              disabled={pending}
              onChange={(event) => {
                setVideoAudioBitrateKbps(event.target.value)
                textAutosaveProps.onChange()
              }}
              onBlur={textAutosaveProps.onBlur}
              onKeyDown={textAutosaveProps.onKeyDown}
            />
            <span className="settings-hint">AAC audio. Default 128.</span>
          </label>
        </fieldset>

        <fieldset className="settings-fieldset">
          <legend>Who can change this</legend>
          <p className="settings-hint">
            Default is Automated (decode to WebP and resize always on). Groups set to Can choose
            see Decode to WebP and Resize next to the upload drop zone in the admin Media library
            and MediaPicker. App admins always can choose there. Member / public uploads stay
            automated — those toggles are never shown on the frontend.
          </p>
          {groups.length === 0 ? (
            <p className="layout-muted" role="status">
              No user groups yet — create groups under Users → Groups to set per-group encode
              choice.
            </p>
          ) : (
            <div className="sf-media-encode-policy-table">
              <div className="sf-media-encode-policy-head" aria-hidden="true">
                <span>Group</span>
                <span>Decode to WebP</span>
                <span>Resize</span>
              </div>
              {groups.map((g) => (
                <div key={g.id} className="sf-media-encode-policy-row">
                  <span
                    className="sf-media-encode-policy-group"
                    style={{ paddingLeft: `${g.depth * 0.85}rem` }}
                  >
                    {g.label}
                  </span>
                  <label className="settings-field">
                    <span className="sr-only">Decode to WebP for {g.label}</span>
                    <select
                      name={`decodeByGroup:${g.id}`}
                      defaultValue={modeFor(rules.decodeByGroup, g.id)}
                      disabled={pending}
                      {...discreteAutosaveProps}
                    >
                      <option value="force">Automated</option>
                      <option value="choose">Can choose</option>
                    </select>
                  </label>
                  <label className="settings-field">
                    <span className="sr-only">Resize for {g.label}</span>
                    <select
                      name={`resizeByGroup:${g.id}`}
                      defaultValue={modeFor(rules.resizeByGroup, g.id)}
                      disabled={pending}
                      {...discreteAutosaveProps}
                    >
                      <option value="force">Automated</option>
                      <option value="choose">Can choose</option>
                    </select>
                  </label>
                </div>
              ))}
            </div>
          )}
        </fieldset>

        {state.error ? (
          <p className="admin-inline-error" role="alert">
            {state.error}
          </p>
        ) : null}
        {pending ? <p className="field-hint">Saving…</p> : null}
      </div>
    </form>
  )
}
