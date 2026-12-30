
import React from 'react';
import { Button } from '@/components/ui/button';
import { Edit, Trash2, Loader2 } from 'lucide-react';

interface AllPostsListProps {
  allPosts: any[];
  loading: boolean;
  onEditPost: (id: string) => void;
  onDeleteClick: (post: any) => void;
}

const AllPostsList = ({ allPosts, loading, onEditPost, onDeleteClick }: AllPostsListProps) => {
  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="animate-spin text-estate-blue" size={32} />
      </div>
    );
  }
  
  if (!allPosts.length) {
    return <p className="rounded-lg border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">No posts found.</p>;
  }
  
  return (
    <div className="w-full overflow-x-auto rounded-lg border border-border">
      <table className="min-w-full divide-y divide-border text-foreground">
        <thead className="bg-muted/60">
          <tr>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Title</th>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Author</th>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Date</th>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
            <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase tracking-wider">Actions</th>
          </tr>
        </thead>
        <tbody className="bg-card divide-y divide-border">
          {allPosts.map((post) => (
            <tr key={post.id}>
              <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-foreground">{post.title}</td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-muted-foreground">
                {post.profiles?.first_name} {post.profiles?.last_name}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-muted-foreground">
                {new Date(post.created_at).toLocaleDateString()}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-muted-foreground">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${post.published ? 'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'}`}>
                  {post.published ? 'Published' : 'Draft'}
                </span>
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Edit ${post.title}`}
                  onClick={() => onEditPost(post.id)}
                  className="text-estate-blue hover:text-estate-darkBlue dark:text-blue-300 dark:hover:text-blue-200 mr-2"
                >
                  <Edit size={16} aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete ${post.title}`}
                  onClick={() => onDeleteClick(post)}
                  className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default AllPostsList;
