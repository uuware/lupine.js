import { Image, Text, View } from 'lupine.native.core';
import { Button, col, Icon, MessageBox, router, Screen, T, t, Toast, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api } from '../shell/api';
import { back, categoryName } from '../shell/parts';
import { favorites, findStory } from '../shell/stories';
import { NotFound } from './about';

/** /story/3: a route of its own, so links, the back button of the browser and the server's page work. */
export const StoryPage = (p: { id: string }) => {
  const story = findStory(Number(p.id));
  if (!story) return <NotFound />;
  const on = () => favorites.has(story.id);
  const toggle = async () => {
    if (!api.user()) {
      if (await MessageBox.confirm({ message: t('story.signInFirst', 'Sign in to keep your favorites'), okText: t('auth.signIn', 'Sign in') })) router.push('/login');
      return;
    }
    favorites.toggle(story.id);
    Toast.success(on() ? t('story.added', 'Added to your favorites') : t('story.removed', 'Removed from your favorites'));
  };
  return (
    <Screen title={story.title} onBack={back} testID='page-story'>
      <Image src={story.cover} resizeMode='cover' style={{ width: '100%', aspectRatio: 800 / 520 }} />
      <View style={{ padding: 16, gap: 10 }}>
        <T kind='title' testID='story-title'>{story.title}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <T kind='secondary'>{story.author}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name={icons.eye} size={16} color={col('textTertiary')} />
            <Text style={{ fontSize: 14, color: col('textTertiary') }}>{String(story.views)}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name={icons.tag} size={16} color={col('textTertiary')} />
            <Text style={{ fontSize: 14, color: col('textTertiary') }}>{() => categoryName(story.category)}</Text>
          </View>
        </View>
        <T>{tr('story.text', 'The text of the story goes here. The stories of this template are samples (app/src/shell/stories.ts); a real app gets them from its API.')}</T>
        <Button
          title={() => (on() ? t('story.unfavorite', 'Remove from favorites') : t('story.favorite', 'Add to favorites'))}
          icon={icons.heart} kind='primary' onPress={toggle} testID='story-favorite'
        />
      </View>
    </Screen>
  );
};
