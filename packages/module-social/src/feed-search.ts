/**
 * product:social feed search (pure).
 *
 * A post is a hit only after matchesHomeFeedVisibilityPredicate, and only when
 * its body contains the query. An open or closed group is a name hit when its
 * name contains the query. Wall text is a post, so a closed group's wall is a
 * hit only when that predicate allows it.
 */

import {
  matchesHomeFeedVisibilityPredicate,
  type HomeFeedVisibilityFacts,
} from './feed'
import type { GroupRecord } from './groups'
import type { PostRecord } from './posts'

export function selectFeedSearchHits(input: {
  query: string
  posts: readonly PostRecord[]
  groups: readonly GroupRecord[]
  viewerUserId: string
  facts: HomeFeedVisibilityFacts
}): { posts: PostRecord[]; groups: GroupRecord[] } {
  const needle = input.query.trim().toLowerCase()
  if (!needle) return { posts: [], groups: [] }

  const posts = input.posts.filter(
    (post) =>
      matchesHomeFeedVisibilityPredicate(post, input.viewerUserId, input.facts) &&
      post.body.toLowerCase().includes(needle),
  )
  const groups = input.groups.filter(
    (group) =>
      group.status === 'active' && group.name.toLowerCase().includes(needle),
  )
  return { posts, groups }
}
