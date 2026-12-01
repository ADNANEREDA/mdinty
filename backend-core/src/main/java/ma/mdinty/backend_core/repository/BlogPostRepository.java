package ma.mdinty.backend_core.repository;

import ma.mdinty.backend_core.entity.BlogPost;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface BlogPostRepository extends JpaRepository<BlogPost, Long> {
    List<BlogPost> findAllByOrderByCreatedAtDesc();
    List<BlogPost> findByStatusOrderByPublishedAtDesc(String status);
}