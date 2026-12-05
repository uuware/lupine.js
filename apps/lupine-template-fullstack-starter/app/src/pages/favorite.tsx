import { For, Show, View } from 'lupine.native.core';
import { Button, EmptyView, Header, router, Screen, tr } from 'lupine.native.components';
import * as icons from 'lupine.core/icons';
import { api } from '../shell/api';
import { SignInFirst, StoryRow } from '../shell/parts';
import { favorites } from '../shell/stories';

/** The favorites of the user (the heart on the page of a story). */
export const Favorite = () => (
  <Screen header={<Header title={tr('nav.favorite', 'Favorites')} />} testID='page-favorite'>
    <View style={{ padding: 16, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
      <Show when={api.user} fallback={<SignInFirst title={tr('favorite.signIn', 'Sign in to see your favorites')} testID='favorite-signin' />}>
        <For
          each={favorites.stories}
          fallback={
            <View style={{ alignItems: 'center', gap: 4 }}>
              <EmptyView icon={icons.heart} title={tr('favorite.none', 'No favorites yet: the heart on a story keeps it here')} />
              <Button title={tr('favorite.browse', 'Browse the stories')} kind='primary' onPress={() => router.navigate('/')} testID='favorite-browse' />
            </View>
          }
        >
          {(story) => <StoryRow story={story} testID={`fav-${story.id}`} />}
        </For>
      </Show>
    </View>
  </Screen>
);
