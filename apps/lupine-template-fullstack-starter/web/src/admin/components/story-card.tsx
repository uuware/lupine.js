import { CssProps, Icon } from 'lupine.web';
import { adminFrameHelper } from 'lupine.api/admin';
import { AdminItemEditPage } from '../pages/admin-item-edit';
import { ActionSheet, Toast } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { StoryCardShortProps } from './story-props';

export const StoryCard = (props: StoryCardShortProps) => {
  const css: CssProps = {
    clear: 'both',
    margin: 'auto',
    height: 'auto',
    lineHeight: '1.6',
    paddingBottom: '16px',
    maxWidth: '100%',
    width: '100%',
    position: 'relative',
    '.story-card-title-link': {
      fontSize: '120%',
      color: 'black',
      fontWeight: 'bold',
    },
    '.story-card-row .tag': {
      color: '#999',
      verticalAlign: 'bottom',
    },
    '.story-card-row .label.name': {
      maxWidth: '110px',
      display: 'inline-block',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      verticalAlign: 'bottom',
    },
    '.story-card-img': {
      float: 'left',
      width: '100%',
    },
    '.story-card-buttons': {
      position: 'absolute',
      top: '-2px',
      right: '0',
      justifyContent: 'flex-end',
    },
    '.story-card-link': {
      textDecoration: 'none',
      color: 'var(--primary-color)',
    },
    '.story-card-title .title': {
      wordBreak: 'break-all',
      fontWeight: 500,
      fontSize: '15px',
      lineHeight: '140%',
    },
    '.story-card-info .author': {
      wordBreak: 'break-all',
      fontSize: '12px',
    },
  };

  const onEdit = () => {
    adminFrameHelper.addPanel(`Edit ${props.id}`, <AdminItemEditPage id={String(props.id)} />);
  };
  const onDelete = async () => {
    const index = await ActionSheet.select({ title: 'Are you sure you want to delete this record and related files?', options: ['Delete'], cancelText: 'Cancel' });
    if (index === 0) {
      props.onDeleted?.();
      Toast.success('Delete successfully');
    }
  };
  return (
    <section css={css} class='story-card-box'>
      {props.management && (
        <div class='story-card-buttons pr-s'>
          <button class='button-base button-ss' onClick={onEdit}>
            Edit
          </button>
          <button class='button-base button-ss' onClick={onDelete}>
            Delete
          </button>
        </div>
      )}
      {/* the page of the story in the app */}
      <a class='story-card-link' href={`/story/${props.id}`}>
        <div class='story-card-img-box'>
          <img class='story-card-img' src={props.cover_file} />
          <div class='story-card-img-tips'>
            <span class='view_count'>
              <Icon name={icons.eye} /> {props.view_count}
            </span>{' '}
            <span class='collect_count'>
              <Icon name={icons.heart} /> {props.collect_count}
            </span>
          </div>
        </div>
        <div class='story-card-row story-card-title'>
          <span class='title'>{props.title}</span>
        </div>
      </a>
      <div class='story-card-row story-card-info'>
        <span class='author'>{props.author}</span>
      </div>
    </section>
  );
};
