import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  MEDIA_LIBRARY_PAGE_SIZE,
  isAdminLibraryUploadAllowed,
  isAdminLibraryVideoFile,
  mediaAdminFileHref,
  mediaLibraryPreviewKind,
  mediaPickerShowsDoc,
  mediaVideoPlaybackSrc,
  mediaVideoPosterSrc,
  parseMediaLibraryPageSize,
  resolveAdminLibraryMime,
} from './library-files'

describe('parseMediaLibraryPageSize', () => {
  it('accepts 50, 100, and 200 and defaults to 50', () => {
    assert.equal(parseMediaLibraryPageSize('50'), 50)
    assert.equal(parseMediaLibraryPageSize('100'), 100)
    assert.equal(parseMediaLibraryPageSize('200'), 200)
    assert.equal(parseMediaLibraryPageSize(undefined), MEDIA_LIBRARY_PAGE_SIZE)
    assert.equal(parseMediaLibraryPageSize('60'), MEDIA_LIBRARY_PAGE_SIZE)
    assert.equal(parseMediaLibraryPageSize('999'), MEDIA_LIBRARY_PAGE_SIZE)
  })
})

describe('admin library file kinds', () => {
  it('keeps images allowed and blocks SVG', () => {
    assert.equal(isAdminLibraryUploadAllowed('image/png', 'a.png'), true)
    assert.equal(isAdminLibraryUploadAllowed('image/jpeg', 'a.jpg'), true)
    assert.equal(isAdminLibraryUploadAllowed('image/svg+xml', 'a.svg'), false)
    assert.equal(isAdminLibraryUploadAllowed('image/png', 'a.svg'), false)
    assert.equal(isAdminLibraryUploadAllowed('', 'photo.webp'), true)
  })

  it('allows Forms document types only when the library opts in', () => {
    assert.equal(isAdminLibraryUploadAllowed('application/pdf', 'a.pdf'), false)
    assert.equal(
      isAdminLibraryUploadAllowed('application/pdf', 'a.pdf', { documents: true }),
      true,
    )
    assert.equal(
      isAdminLibraryUploadAllowed(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'a.docx',
        { documents: true },
      ),
      true,
    )
    assert.equal(
      isAdminLibraryUploadAllowed('', 'notes.txt', { documents: true }),
      true,
    )
    assert.equal(
      isAdminLibraryUploadAllowed('application/json', 'a.json', { documents: true }),
      true,
    )
    assert.equal(isAdminLibraryUploadAllowed('application/json', 'a.json'), false)
    assert.equal(
      isAdminLibraryUploadAllowed('application/x-msdownload', 'a.exe', { documents: true }),
      false,
    )
  })

  it('allows standing video types only when the library opts in', () => {
    assert.equal(isAdminLibraryVideoFile('video/mp4', 'clip.mp4'), true)
    assert.equal(isAdminLibraryVideoFile('', 'clip.mov'), true)
    assert.equal(isAdminLibraryUploadAllowed('video/mp4', 'clip.mp4', { documents: true }), false)
    assert.equal(
      isAdminLibraryUploadAllowed('video/mp4', 'clip.mp4', { documents: true, video: true }),
      true,
    )
    assert.equal(
      isAdminLibraryUploadAllowed('video/webm', 'clip.webm', { documents: true, video: true }),
      true,
    )
  })

  it('fills an empty browser MIME from the extension', () => {
    assert.equal(resolveAdminLibraryMime('', 'scan.pdf'), 'application/pdf')
    assert.equal(resolveAdminLibraryMime('image/png', 'a.png'), 'image/png')
  })

  it('classifies previews and routes private files through the admin attachment URL', () => {
    assert.equal(mediaLibraryPreviewKind('application/pdf', 'a.pdf'), 'pdf')
    assert.equal(mediaLibraryPreviewKind('text/plain', 'a.txt'), 'text')
    assert.equal(mediaLibraryPreviewKind('image/png', 'a.png'), 'image')
    assert.equal(mediaLibraryPreviewKind('image/svg+xml', 'a.svg'), 'file')
    assert.equal(mediaLibraryPreviewKind('video/mp4', 'clip.mp4'), 'video')
    assert.equal(mediaLibraryPreviewKind('', 'clip.mov'), 'video')
    assert.equal(mediaAdminFileHref({ id: '9', private: false, folder: 'general' }), null)
    assert.equal(
      mediaAdminFileHref({ id: '9', private: true, folder: 'general' }, { inline: true }),
      '/api/admin/form-attachments/9?inline=1',
    )
    assert.equal(
      mediaAdminFileHref({ id: '4', folder: 'forms' }),
      '/api/admin/form-attachments/4',
    )
  })

  it('success: a stored video classifies as video for the library card and player', () => {
    assert.equal(mediaLibraryPreviewKind('video/mp4', 'clip.mp4'), 'video')
    assert.equal(mediaLibraryPreviewKind('video/webm', 'clip.webm'), 'video')
    assert.equal(mediaLibraryPreviewKind('video/quicktime', 'clip.mov'), 'video')
    assert.equal(mediaVideoPlaybackSrc('vid-1'), '/api/media/vid-1')
    assert.equal(mediaVideoPosterSrc('vid-1'), '/api/media/vid-1?variant=thumbnail')
  })

  it('image picker hides video; video picker lists only video', () => {
    assert.equal(mediaPickerShowsDoc('image', 'video/mp4', 'clip.mp4'), false)
    assert.equal(mediaPickerShowsDoc('image', 'image/jpeg', 'photo.jpg'), true)
    assert.equal(mediaPickerShowsDoc('video', 'video/mp4', 'clip.mp4'), true)
    assert.equal(mediaPickerShowsDoc('video', 'image/jpeg', 'photo.jpg'), false)
  })

  it('pdf picker lists only PDFs', () => {
    assert.equal(mediaPickerShowsDoc('pdf', 'application/pdf', 'contract.pdf'), true)
    assert.equal(mediaPickerShowsDoc('pdf', 'image/jpeg', 'photo.jpg'), false)
    assert.equal(mediaPickerShowsDoc('pdf', 'video/mp4', 'clip.mp4'), false)
    assert.equal(mediaPickerShowsDoc('image', 'application/pdf', 'contract.pdf'), true)
  })

  it('failure: a PDF stays a PDF badge and an image stays an image thumb', () => {
    assert.equal(mediaLibraryPreviewKind('application/pdf', 'a.pdf'), 'pdf')
    assert.equal(mediaLibraryPreviewKind('image/jpeg', 'photo.jpg'), 'image')
    assert.equal(mediaLibraryPreviewKind('image/webp', 'poster.webp'), 'image')
    assert.equal(isAdminLibraryUploadAllowed('video/mp4', 'clip.mp4'), false)
  })
})
