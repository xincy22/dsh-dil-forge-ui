/**
 * DIL — the media family.
 *
 * avatar, image, gallery, icon. A diameter, a grid column count and a source
 * are the only data these carry; the frame, the ring and the caption are
 * classes.
 *
 * @module dil-plugin/render/draw/media
 */
import { cx, radiusClass, toneClass, galleryClass } from '../../theme.js'
import { el, str } from '../dom.js'
import { register } from '../registry.js'

register({
  avatar: (node, props, ctx) => {
    const size = props.size === 'lg' ? 'dil-avatar-lg' : props.size === 'sm' ? 'dil-avatar-sm' : 'dil-avatar-md'
    if (props.src !== undefined) {
      return el(ctx, 'span', { className: cx('dil-el', 'dil-avatar', size) }, el(ctx, 'img', {
        src: props.src, alt: str(props.name),
      }, []))
    }
    return el(ctx, 'span', { className: cx('dil-el', 'dil-avatar', size) },
      str(props.name, '?').trim().slice(0, 1).toUpperCase())
  },

  image: (node, props, ctx) => el(ctx, 'figure', {
    className: cx('dil-el', 'dil-image'),
  }, [
    el(ctx, 'img', {
      src: props.src, alt: str(props.alt), loading: 'lazy',
      className: cx('dil-el', props.radius === undefined ? 'dil-radius-md' : radiusClass(props.radius, 'md')),
    }, []),
    props.caption === undefined ? null : el(ctx, 'figcaption', {
      className: cx('dil-el', 'dil-image-caption'),
    }, str(props.caption)),
  ]),

  gallery: (node, props, ctx) => el(ctx, 'div', {
    className: cx('dil-el', 'dil-gallery', galleryClass(props.columns)),
  }, (props.items === undefined ? [] : props.items).map((item, index) => el(ctx, 'figure', {
    key: 'g' + index,
    className: cx('dil-el', 'dil-gallery-item'),
  }, [
    el(ctx, 'img', {
      src: item === null || item === undefined ? undefined : item.src,
      alt: item === null || item === undefined ? '' : str(item.alt),
      loading: 'lazy',
    }, []),
    item === null || item === undefined || item.caption === undefined
      ? null : el(ctx, 'figcaption', {
        className: cx('dil-el', 'dil-gallery-caption'),
      }, str(item.caption)),
  ]))),

  icon: (node, props, ctx) => el(ctx, 'span', {
    className: cx('dil-el', 'dil-icon', props.tone === undefined ? undefined : toneClass(props.tone)),
  }, str(props.name, '\u2022').slice(0, 2)),

  /* The catalog's chart props are shaped for a plotting library this host does
   * not ship. One series is drawn as a line; anything else says so, because a
   * silently blank plot area is worse than an explicit sentence. Only the
   * coordinates stay inline: they are the series. */
})
