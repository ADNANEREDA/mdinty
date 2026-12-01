import { Component, computed, inject, OnInit, PLATFORM_ID, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NavbarComponent } from '../../layout/navbar/navbar';
import { FooterComponent } from '../../layout/footer/footer';
import { AdminService } from '../../admin/admin.service';
import { BlogPost } from '../../admin/admin.model';

export interface BlogArticle {
  id: number | string;
  title: string;
  subtitle?: string;
  category: string;
  district: string;
  publishedAt: string;
  readTime: string;
  author: string;
  image?: string;
  excerpt: string;
  content: string[];
  tags: string[];
  featured?: boolean;
}

@Component({
  selector: 'app-blog',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, NavbarComponent, FooterComponent],
  templateUrl: './blog.component.html',
  styleUrl: './blog.component.scss',
})
export class BlogComponent implements OnInit {
  private adminService = inject(AdminService);
  private platformId = inject(PLATFORM_ID);

  selectedCategory = signal<string>('Tous');
  searchQuery = signal<string>('');
  selectedArticle = signal<BlogArticle | null>(null);
  isLoading = signal<boolean>(false);
  articles = signal<BlogArticle[]>(this.getFallbackArticles());

  categories = computed(() => {
    const dynamicCats = this.articles()
      .map((a) => a.category)
      .filter((c): c is string => Boolean(c && c.trim()));
    return ['Tous', ...Array.from(new Set(dynamicCats))];
  });

  filteredArticles = computed(() => {
    const cat = this.selectedCategory();
    const q = this.searchQuery().trim().toLowerCase();

    return this.articles().filter((article) => {
      const matchesCat = cat === 'Tous' || article.category === cat;
      const matchesQuery =
        !q ||
        article.title.toLowerCase().includes(q) ||
        (article.subtitle ?? '').toLowerCase().includes(q) ||
        article.excerpt.toLowerCase().includes(q) ||
        article.district.toLowerCase().includes(q) ||
        article.tags.some((t) => t.toLowerCase().includes(q));

      return matchesCat && matchesQuery;
    });
  });

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadPublishedArticles();
    }
  }

  private loadPublishedArticles(): void {
    this.isLoading.set(true);

    this.adminService.getPublicBlogPosts().subscribe({
      next: (posts: BlogPost[]) => {
        const list = Array.isArray(posts) ? posts : [];
        const published = list
          .filter((post) => String(post?.status ?? 'PUBLIE').toUpperCase() === 'PUBLIE')
          .map((post, idx) => this.mapAdminPost(post, idx));

        if (published.length > 0) {
          published.sort(
            (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured))
          );
          this.articles.set(published);
        }
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Erreur chargement articles publics du blog:', err);
        this.isLoading.set(false);
      },
    });
  }

  private mapAdminPost(post: any, index: number): BlogArticle {
    const rawContent = post.content ?? post.summary ?? '';
    const paragraphs = String(rawContent)
      .split(/\n\s*\n|\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean);

    const rawTags = Array.isArray(post.tags) ? post.tags : String(post.tags ?? '').split(',');
    const tags = rawTags
      .map((t: any) => String(t).replace(/^#/, '').trim())
      .filter(Boolean);

    const mins =
      Number(post.readingTimeMinutes) > 0 ? `${post.readingTimeMinutes} min` : '3 min';

    return {
      id: post.id ?? index + 1,
      featured: Boolean(post.featured),
      title: post.title ?? 'Article officiel Mdinty',
      subtitle: post.subtitle ?? '',
      category: post.category ?? 'Actualité',
      district: post.district ?? 'Fès · Smart City',
      publishedAt: post.publishedAt ?? post.createdAt?.slice?.(0, 10) ?? 'Publié',
      readTime: mins,
      author: post.authorName ?? 'Administration Mdinty Fès',
      image: post.imageUrl || '/hero-fes.png',
      excerpt: post.summary ?? paragraphs[0] ?? '',
      content: paragraphs.length > 0 ? paragraphs : [post.summary ?? ''],
      tags: tags.length > 0 ? tags : ['Fès'],
    };
  }

  private getFallbackArticles(): BlogArticle[] {
    return [
      {
        id: 1,
        featured: true,
        title: 'Plantation d’oliviers et d’arbres résistants à la sécheresse à Saïss',
        category: 'Environnement',
        district: 'Saïss · Route d’Immouzzer',
        publishedAt: '28 Nov 2026',
        readTime: '4 min',
        author: 'Pôle Espaces Verts · Mdinty Fès',
        image: '/hero-fes.png',
        excerpt:
          'Déploiement d’une nouvelle bande arborée adaptée au climat local pour réduire les îlots de chaleur et structurer les abords routiers.',
        content: [
          'À la suite de plusieurs signalements et propositions citoyennes liées à l’ombre et à la fraîcheur urbaine, une campagne ciblée de plantation d’oliviers et d’espèces peu gourmandes en eau a été lancée sur l’axe Saïss – Route d’Immouzzer.',
          'L’irrigation goutte-à-goutte et le paillage organique sont intégrés dès la plantation afin d’optimiser la reprise des jeunes plants tout en maîtrisant la consommation hydrique.',
        ],
        tags: ['Saïss', 'Arbres', 'Climat'],
      },
      {
        id: 2,
        title: 'Modernisation LED basse consommation autour de Bab Boujloud et de la Médina',
        category: 'Éclairage',
        district: 'Médina · Bab Boujloud',
        publishedAt: '22 Nov 2026',
        readTime: '3 min',
        author: 'Service Éclairage Public',
        image: '/hero-fes.png',
        excerpt:
          'Remplacement progressif d’anciens points lumineux par des luminaires LED à haut rendement pour renforcer la sécurité et la sobriété énergétique.',
        content: [
          'La mise à niveau de l’éclairage public autour des accès de la Médina vise à améliorer la visibilité nocturne des piétons tout en réduisant sensiblement la facture énergétique municipale.',
        ],
        tags: ['Éclairage LED', 'Médina', 'Sécurité'],
      },
    ];
  }

  setCategory(cat: string): void {
    this.selectedCategory.set(cat);
  }

  openArticle(article: BlogArticle): void {
    this.selectedArticle.set(article);
  }

  closeArticle(): void {
    this.selectedArticle.set(null);
  }
}