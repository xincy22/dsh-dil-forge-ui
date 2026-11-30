/**
 * DIL — the media family.
 *
 * avatar, image, gallery, icon, carousel. Vector icons resolve from the local
 * stroke icon set; carousel accepts either structured `items` or arbitrary DIL
 * children (e.g. cards with SVG schematics) inside a snap-scrolling track.
 *
 * @module dil-core/render/draw/media
 */
import { cx, gap, radiusClass, toneClass, galleryClass } from '../../theme/index.js'
import { el, str, kids, gapStyle, safeImageUrl } from '../dom.js'
import { register, lookup } from '../registry.js'
import { renderIconSvg } from '../icons.js'

const RATIO_CLASS = Object.assign(Object.create(null), {
  '1:1': 'dil-ratio-1x1',
  '4:3': 'dil-ratio-4x3',
  '16:9': 'dil-ratio-16x9',
  '3:2': 'dil-ratio-3x2',
})

const ratioClassOf = (ratio) => (ratio !== undefined && Object.prototype.hasOwnProperty.call(RATIO_CLASS, ratio) ? RATIO_CLASS[ratio] : undefined)

register({
  avatar: (node, props, ctx) => {
    const size = props.size === 'lg' ? 'dil-avatar-lg' : props.size === 'sm' ? 'dil-avatar-sm' : 'dil-avatar-md'
    const src = safeImageUrl(props.src)
    if (src !== undefined) {
      return el(ctx, 'span', { className: cx('dil-el', 'dil-avatar', size) }, el(ctx, 'img', {
        src, alt: str(props.name),
      }, []))
    }
    return el(ctx, 'span', { className: cx('dil-el', 'dil-avatar', size) },
      str(props.name, '?').trim().slice(0, 1).toUpperCase())
  },

  image: (node, props, ctx) => el(ctx, 'figure', {
    className: cx('dil-el', 'dil-image'),
  }, [
    el(ctx, 'img', {
      src: safeImageUrl(props.src), alt: str(props.alt), loading: 'lazy',
      className: cx(
        'dil-el',
        props.radius === undefined ? 'dil-radius-md' : radiusClass(props.radius, 'md'),
        ratioClassOf(props.ratio),
      ),
    }, []),
    props.caption === undefined ? null : el(ctx, 'figcaption', {
      className: cx('dil-el', 'dil-image-caption'),
    }, str(props.caption)),
  ]),

  gallery: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-gallery', galleryClass(props.columns)),
  }, (Array.isArray(props.items) ? props.items : []).map((item, index) => el(ctx, 'figure', {
    key: 'g' + index,
    className: cx('dil-el', 'dil-gallery-item'),
  }, [
    el(ctx, 'img', {
      src: item === null || item === undefined ? undefined : safeImageUrl(item.src),
      alt: item === null || item === undefined ? '' : str(item.alt),
      loading: 'lazy',
      className: cx('dil-el', ratioClassOf(props.ratio)),
    }, []),
    item === null || item === undefined || item.caption === undefined
      ? null : el(ctx, 'figcaption', {
        className: cx('dil-el', 'dil-gallery-caption'),
      }, str(item.caption)),
  ]))),

  icon: (node, props, ctx) => {
    const glyph = renderIconSvg(ctx, props.name, props.size || 'md')
    return el(ctx, 'span', {
      className: cx('dil-el', 'dil-icon', props.tone === undefined ? undefined : toneClass(props.tone)),
    }, glyph !== null ? glyph : str(props.name, '\u2022').slice(0, 2))
  },

  /* Horizontal scroll gallery with smooth prev/next chevron buttons. */
  carousel: (node, props, ctx) => {
    const visibleKids = Array.isArray(node.children)
      ? node.children.filter((c) => c !== null && c !== undefined && !(c.type === '#text' && String(c.text || '').trim() === ''))
      : []
    const hasKids = visibleKids.length > 0
    const rawW = Number(props.itemWidth)
    const tileStyle = props.itemWidth !== undefined && Number.isFinite(rawW) && rawW > 0 ? { flex: '0 0 ' + rawW + 'px' } : undefined
    const trackItems = hasKids
      ? visibleKids.map((child, index) => el(ctx, 'article', {
        key: 'slide' + index,
        className: cx('dil-el', 'dil-carousel-slide'),
        style: tileStyle,
      }, lookup()(child, ctx)))
      : (Array.isArray(props.items) ? props.items : []).map((item, index) => {
        const entry = item === null || item === undefined ? {} : item
        const rawSrc = entry.image !== undefined ? entry.image : entry.src
        const imgSrc = safeImageUrl(rawSrc)
        return el(ctx, 'article', {
          key: 'car' + index,
          className: cx('dil-el', imgSrc !== undefined ? 'dil-carousel-slide' : 'dil-carousel-item',
            entry.tone === undefined ? undefined : toneClass(entry.tone)),
          style: tileStyle,
        }, [
          imgSrc === undefined ? null : el(ctx, 'div', { className: cx('dil-el', 'dil-carousel-media') },
            el(ctx, 'img', { src: imgSrc, alt: str(entry.alt || entry.title), loading: 'lazy' }, [])),
          el(ctx, 'div', { className: cx('dil-el', 'dil-carousel-copy') }, [
            el(ctx, 'strong', { className: cx('dil-el', 'dil-carousel-title') },
              str(entry.title, 'tile ' + (index + 1))),
            entry.subtitle === undefined
              ? null : el(ctx, 'span', { className: cx('dil-el', 'dil-carousel-caption') }, str(entry.subtitle)),
            entry.body === undefined
              ? null : el(ctx, 'span', { className: cx('dil-el', 'dil-carousel-body') }, str(entry.body)),
            entry.caption === undefined
              ? null : el(ctx, 'span', { className: cx('dil-el', 'dil-carousel-caption') }, str(entry.caption)),
          ]),
        ])
      })
    const chevron = (dir) => el(ctx, 'button', {
      key: 'nav-' + dir,
      type: 'button',
      className: cx('dil-el', 'dil-carousel-nav', 'dil-carousel-nav-' + dir),
      'aria-label': dir === 'prev' ? '上一项' : '下一项',
      'data-carousel-nav': dir,
      'data-hidden': dir === 'prev' ? 'true' : undefined,
    }, renderIconSvg(ctx, dir === 'prev' ? 'chevron-left' : 'chevron-right', 16))
    return el(ctx, 'div', {
      className: cx('dil-el', 'dil-carousel'),
      role: 'region',
      'aria-label': props.label === undefined ? undefined : str(props.label),
    }, [
      chevron('prev'),
      el(ctx, 'div', {
        key: 'track',
        className: cx('dil-el', 'dil-carousel-track', gap(props.gap)),
        style: gapStyle(props.gap),
      }, trackItems),
      chevron('next'),
    ])
  },
})
