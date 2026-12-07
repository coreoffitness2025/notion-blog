import type { Metadata } from "next";
import Link from "next/link";
import { getDictionary } from "@/lib/i18n";
import {
  getExerciseById,
  getAllExerciseIds,
  EXERCISE_DATABASE,
  type Exercise,
} from "@/data/exerciseDatabase";
import { notFound } from "next/navigation";
import Image from "next/image";
import { getExerciseImages } from "@/data/exerciseGifMap";
import AdSense from "@/components/AdSense";
import ScaleStoreCTA from "@/components/ScaleStoreCTA";
import RelatedPosts from "@/components/RelatedPosts";
import { relatedPostsForExercise } from "@/lib/relatedPosts";
import { EXERCISE_GUIDE_BOOST } from "@/data/exerciseGuideBoost";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || "https://coreviafitness.com";

// ── Static Params: 99 exercises ──
export const revalidate = false; // 데이터(코드·posts-cache)는 빌드 때만 바뀐다 — 주기 재렌더는 같은 쪽을 다시 그리는 CPU 낭비(2026-12-07)

export function generateStaticParams() {
  return getAllExerciseIds().map((id) => ({ id }));
}

// ── SEO Metadata ──
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { locale, id } = await params;
  const exercise = getExerciseById(id);
  if (!exercise) return { title: "Not Found" };

  const isKo = locale === "ko";
  const name = isKo ? exercise.name : exercise.nameEn;
  const muscles = isKo
    ? exercise.muscles.primary.join(", ")
    : exercise.musclesEn.primary.join(", ");
  const path = `/guide/workout/exercises/${id}`;
  const pageUrl = isKo ? `${siteUrl}${path}` : `${siteUrl}/${locale}${path}`;

  const diffLabel = isKo
    ? { beginner: "초급", intermediate: "중급", advanced: "고급" }
    : { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };
  // 보강 처리군(10/27) — 한국어 쪽만 쪽별 대표 이미지·설명문. 나머지 쪽은 대조군이라 그대로.
  const boost = isKo ? EXERCISE_GUIDE_BOOST[id] : undefined;

  return {
    title: isKo
      ? `${name} 자세 & 운동법 - ${muscles} 타겟 (${diffLabel[exercise.difficulty]})`
      : `${name} Form & Guide - ${muscles} (${diffLabel[exercise.difficulty]})`,
    description: boost
      ? boost.description
      : isKo
      ? `${name} 운동의 올바른 자세와 단계별 운동 방법을 확인하세요. 타겟 근육: ${muscles}. 난이도: ${diffLabel[exercise.difficulty]}. 무료 운동 가이드.`
      : `Learn proper ${name} form with step-by-step instructions. Target muscles: ${muscles}. Difficulty: ${diffLabel[exercise.difficulty]}. Free exercise guide.`,
    keywords: isKo
      ? [name, `${name} 자세`, `${name} 운동법`, ...exercise.muscles.primary, exercise.category]
      : [name, `${name} form`, `${name} technique`, ...exercise.musclesEn.primary, exercise.categoryEn],
    alternates: {
      canonical: pageUrl,
      languages: {
        ko: `${siteUrl}/guide/workout/exercises/${id}`,
        en: `${siteUrl}/en/guide/workout/exercises/${id}`,
      },
    },
    // 구글봇만 색인 제외(2026-10-22 대표 '구글 색인 문제부터') — 자동 생성 가이드 1만여 쪽이 '크롤링됨-미색인'으로 쌓여
    // 구글이 이 도메인에서 새 주소를 아예 발견하지 않는다(크롤 통계 90일 '발견' 0%). 네이버(Yeti) 유입원이라 일반 robots 는 index 유지.
    robots: { index: true, follow: true, googleBot: { index: false, follow: true } },
    openGraph: {
      title: isKo
        ? `${name} 운동 가이드`
        : `${name} Exercise Guide`,
      description: isKo
        ? `${name}의 올바른 자세, 타겟 근육, 운동 팁`
        : `${name} proper form, target muscles & tips`,
      url: pageUrl,
      siteName: "CoreVia",
      locale: isKo ? "ko_KR" : "en_US",
      type: "article",
      ...(boost ? { images: [{ url: boost.ogImage, width: 1080, height: 1350, alt: `${name} 자세` }] } : {}),
    },
  };
}

// ── JSON-LD: HowTo Schema ──
function getJsonLd(exercise: Exercise, locale: string) {
  const isKo = locale === "ko";
  const name = isKo ? exercise.name : exercise.nameEn;
  const instructions = isKo ? exercise.instructions : exercise.instructionsEn;
  const tips = isKo ? exercise.tips : exercise.tipsEn;

  const prefix = isKo ? "" : "/en";
  return [
    {
      "@context": "https://schema.org",
      "@type": "HowTo",
      name: isKo ? `${name} 운동 방법` : `How to do ${name}`,
      description: isKo
        ? `${name} 운동의 올바른 자세와 단계별 가이드`
        : `Step-by-step guide for proper ${name} form`,
      step: instructions.map((text, idx) => ({
        "@type": "HowToStep",
        position: idx + 1,
        text,
      })),
      supply: exercise.equipment.map((eq) => ({
        "@type": "HowToSupply",
        name: eq,
      })),
      tip: tips.map((t) => ({
        "@type": "HowToTip",
        text: t,
      })),
      inLanguage: isKo ? "ko" : "en",
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: isKo ? "피트니스 가이드" : "Fitness Guide", item: `${siteUrl}${prefix}/guide` },
        { "@type": "ListItem", position: 2, name: isKo ? "운동 가이드" : "Workout Guide", item: `${siteUrl}${prefix}/guide/workout` },
        { "@type": "ListItem", position: 3, name: isKo ? "운동 자세 사전" : "Exercise Library", item: `${siteUrl}${prefix}/guide/workout/exercises` },
        { "@type": "ListItem", position: 4, name: name },
      ],
    },
  ];
}

// ── Related exercises (same body part) ──
function getRelatedExercises(exercise: Exercise, limit = 4): Exercise[] {
  return EXERCISE_DATABASE.filter(
    (e) =>
      e.id !== exercise.id &&
      e.bodyPart.some((bp) => exercise.bodyPart.includes(bp))
  ).slice(0, limit);
}

// ── Page Component ──
export default async function ExerciseDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  const exercise = getExerciseById(id);
  if (!exercise) notFound();

  const dict = getDictionary(locale);
  const t = dict.guideSubpages.exercises;
  const isEn = locale === "en";
  const prefix = locale === "ko" ? "" : `/${locale}`;

  const name = isEn ? exercise.nameEn : exercise.name;
  const secondaryName = isEn ? exercise.name : exercise.nameEn;
  const instructions = isEn ? exercise.instructionsEn : exercise.instructions;
  const tips = isEn ? exercise.tipsEn : exercise.tips;
  const primaryMuscles = isEn ? exercise.musclesEn.primary : exercise.muscles.primary;
  const secondaryMuscles = isEn ? exercise.musclesEn.secondary : exercise.muscles.secondary;
  const category = isEn ? exercise.categoryEn : exercise.category;
  const related = getRelatedExercises(exercise);
  const images = getExerciseImages(id);

  const difficultyLabel = t.difficulty[exercise.difficulty as keyof typeof t.difficulty] || exercise.difficulty;
  const difficultyColor = {
    beginner: "bg-[var(--corevia-primary)]/5 text-[var(--corevia-primary)]/70 border-[var(--corevia-primary)]/10",
    intermediate: "bg-[var(--corevia-primary)]/10 text-[var(--corevia-primary)] border-[var(--corevia-primary)]/20",
    advanced: "bg-[var(--corevia-primary)]/20 text-[var(--corevia-primary)] border-[var(--corevia-primary)]/30",
  }[exercise.difficulty] || "bg-gray-100 text-gray-500";

  const equipmentLabels: Record<string, { ko: string; en: string }> = {
    barbell: { ko: "바벨", en: "Barbell" },
    dumbbell: { ko: "덤벨", en: "Dumbbell" },
    machine: { ko: "머신", en: "Machine" },
    cable: { ko: "케이블", en: "Cable" },
    bench: { ko: "벤치", en: "Bench" },
    "pull-up-bar": { ko: "풀업 바", en: "Pull-up Bar" },
    treadmill: { ko: "트레드밀", en: "Treadmill" },
    cycling: { ko: "사이클", en: "Cycling Machine" },
    elliptical: { ko: "일립티컬", en: "Elliptical" },
    rowing: { ko: "로잉 머신", en: "Rowing Machine" },
    stepmill: { ko: "스텝밀", en: "Stepmill" },
    "ez-bar": { ko: "EZ 바", en: "EZ Bar" },
    "smith-machine": { ko: "스미스 머신", en: "Smith Machine" },
    "leg-press-machine": { ko: "레그프레스 머신", en: "Leg Press Machine" },
    "hack-squat-machine": { ko: "핵스쿼트 머신", en: "Hack Squat Machine" },
    "lat-pulldown-machine": { ko: "랫 풀다운 머신", en: "Lat Pulldown Machine" },
    "cable-machine": { ko: "케이블 머신", en: "Cable Machine" },
    "pec-deck": { ko: "펙덱 머신", en: "Pec Deck Machine" },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(getJsonLd(exercise, locale)) }}
      />
      <main className="min-h-screen bg-[var(--corevia-bg)]">
        {/* Breadcrumb */}
        <nav className="border-b border-gray-200 py-4 px-4">
          <div className="max-w-4xl mx-auto flex items-center gap-2 text-sm text-gray-500">
            <Link href={`${prefix}/guide`} className="hover:text-gray-800 transition-colors">
              {dict.nav.guide}
            </Link>
            <span>/</span>
            <Link
              href={`${prefix}/guide/workout/exercises`}
              className="hover:text-gray-800 transition-colors"
            >
              {t.title}
            </Link>
            <span>/</span>
            <span className="text-gray-800 font-medium">{name}</span>
          </div>
        </nav>

        <div className="max-w-4xl mx-auto px-4 py-8">
          {/* Header */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-800 mb-1">{name}</h1>
            <p className="text-lg text-gray-500 mb-4">{secondaryName}</p>
            <div className="flex flex-wrap gap-2">
              <span className={`px-3 py-1 rounded-full text-sm font-medium border ${difficultyColor}`}>
                {difficultyLabel}
              </span>
              <span className="px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-sm">
                {category}
              </span>
            </div>
          </div>

          {/* Exercise Images — Start & End Position */}
          {images && (
            <section className="mb-8">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                  <div className="relative w-full h-[300px] bg-gray-50">
                    <Image
                      src={images[0]}
                      alt={`${name} - ${isEn ? "starting position" : "시작 자세"}`}
                      fill
                      className="object-contain"
                      unoptimized
                      priority
                    />
                  </div>
                  <p className="text-center text-sm text-gray-500 py-2 font-medium">
                    {isEn ? "Starting Position" : "시작 자세"}
                  </p>
                </div>
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                  <div className="relative w-full h-[300px] bg-gray-50">
                    <Image
                      src={images[1]}
                      alt={`${name} - ${isEn ? "end position" : "종료 자세"}`}
                      fill
                      className="object-contain"
                      unoptimized
                    />
                  </div>
                  <p className="text-center text-sm text-gray-500 py-2 font-medium">
                    {isEn ? "End Position" : "종료 자세"}
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* Target Muscles */}
          <section className="mb-8">
            <h2 className="text-xl font-bold text-gray-800 mb-3">
              {isEn ? "Target Muscles" : "타겟 근육"}
            </h2>
            <div className="flex flex-wrap gap-2">
              {primaryMuscles.map((muscle) => (
                <span
                  key={muscle}
                  className="px-3 py-1.5 bg-[var(--corevia-primary)]/10 text-[var(--corevia-primary)] rounded-full text-sm font-medium"
                >
                  {muscle} {isEn ? "(primary)" : "(주동근)"}
                </span>
              ))}
              {secondaryMuscles.map((muscle) => (
                <span
                  key={muscle}
                  className="px-3 py-1.5 bg-gray-100 text-gray-600 rounded-full text-sm"
                >
                  {muscle}
                </span>
              ))}
            </div>
          </section>

          {/* Equipment */}
          {exercise.equipment.length > 0 && (
            <section className="mb-8">
              <h2 className="text-xl font-bold text-gray-800 mb-3">
                {isEn ? "Equipment" : "필요 장비"}
              </h2>
              <div className="flex flex-wrap gap-2">
                {exercise.equipment.map((eq) => (
                  <span
                    key={eq}
                    className="px-3 py-1.5 bg-gray-50 text-gray-700 rounded-lg text-sm border border-gray-200"
                  >
                    {equipmentLabels[eq]?.[isEn ? "en" : "ko"] || eq}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Key points — 보강 처리군(10/27) 한국어 쪽만 */}
          {!isEn && EXERCISE_GUIDE_BOOST[exercise.id] && (
            <section className="mb-8">
              <h2 className="text-xl font-bold text-gray-800 mb-4">자세 점검 포인트</h2>
              <ul className="space-y-2 list-disc pl-5 text-gray-700 leading-relaxed">
                {EXERCISE_GUIDE_BOOST[exercise.id].points.map((pt, idx) => (
                  <li key={idx}>{pt}</li>
                ))}
              </ul>
            </section>
          )}

          {/* Instructions */}
          <section className="mb-8">
            <h2 className="text-xl font-bold text-gray-800 mb-4">
              {isEn ? "How to Perform" : "운동 방법"}
            </h2>
            <ol className="space-y-3">
              {instructions.map((instruction, idx) => (
                <li key={idx} className="flex gap-3">
                  <span className="flex-shrink-0 w-7 h-7 bg-[var(--corevia-primary)] text-white rounded-full flex items-center justify-center text-sm font-medium">
                    {idx + 1}
                  </span>
                  <span className="text-gray-700 leading-relaxed pt-0.5">{instruction}</span>
                </li>
              ))}
            </ol>
          </section>


          {/* Tips */}
          <section className="mb-8">
            <div className="bg-gray-50 rounded-xl p-6">
              <h2 className="text-xl font-bold text-gray-800 mb-4">
                {isEn ? "Tips" : "팁"}
              </h2>
              <ul className="space-y-2">
                {tips.map((tip, idx) => (
                  <li key={idx} className="flex gap-2 text-gray-700">
                    <span className="text-[var(--corevia-primary)] flex-shrink-0">✓</span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* AdSense */}
          <AdSense slot="auto" className="mb-8" />

          {/* App CTA — banner style */}
          <section className="mb-8 rounded-2xl overflow-hidden border border-gray-200">
            <img
              src={isEn ? "/cta-banner-en.png" : "/cta-banner.png"}
              alt="CoreVia Fitness - 진짜 온라인 PT"
              className="w-full h-auto"
            />
            <div className="bg-white px-6 py-5 text-center">
              <p className="text-lg font-bold text-gray-800 mb-1">
                {isEn
                  ? "Start your fitness journey with CoreVia"
                  : "진짜 온라인 PT, CoreVia Fitness와 운동을 시작해보세요"}
              </p>
              <p className="text-gray-500 text-sm mb-4">
                {isEn
                  ? "Expert trainer tips, personalized programs, and AI coaching — all in one app."
                  : "전문 트레이너 팁, 맞춤 프로그램, AI 코칭까지 — 하나의 앱으로."}
              </p>
              <div className="flex justify-center gap-3">
                <a
                  href="https://apps.apple.com/app/corevia-fitness/id6753667196"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-gray-900 text-white px-6 py-3 rounded-xl text-sm font-semibold hover:bg-gray-800 transition-colors"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>
                  App Store
                </a>
                <a
                  href="/go?p=android&c=site-exercise"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-[var(--corevia-primary)] text-white px-6 py-3 rounded-xl text-sm font-semibold hover:bg-blue-600 transition-colors"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor"><path d="M3.609 1.814L13.792 12 3.61 22.186a.996.996 0 0 1-.61-.92V2.734a1 1 0 0 1 .609-.92zm10.89 10.893l2.302 2.302-10.937 6.333 8.635-8.635zm3.199-3.199l2.807 1.626a1 1 0 0 1 0 1.732l-2.808 1.626L15.206 12l2.492-2.492zM5.864 2.658L16.8 8.99l-2.302 2.302-8.634-8.634z"/></svg>
                  Google Play
                </a>
              </div>
            </div>
          </section>

          <ScaleStoreCTA locale={locale} medium="exercise" detail={id} className="mb-8" />

          {/* Related Exercises */}
          {related.length > 0 && (
            <section className="mb-8">
              <h2 className="text-xl font-bold text-gray-800 mb-4">
                {isEn ? "Related Exercises" : "관련 운동"}
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {related.map((rel) => {
                  const relImages = getExerciseImages(rel.id);
                  return (
                    <Link
                      key={rel.id}
                      href={`${prefix}/guide/workout/exercises/${rel.id}`}
                      className="bg-white border border-gray-100 rounded-xl overflow-hidden hover:border-[var(--corevia-primary)]/30 transition-all"
                    >
                      {relImages && (
                        <div className="relative w-full h-28 bg-gray-50">
                          <Image
                            src={relImages[0]}
                            alt={isEn ? rel.nameEn : rel.name}
                            fill
                            className="object-contain"
                            unoptimized
                          />
                        </div>
                      )}
                      <div className="p-3">
                        <h3 className="font-bold text-gray-800 text-sm mb-1">
                          {isEn ? rel.nameEn : rel.name}
                        </h3>
                        <p className="text-xs text-gray-500">
                          {(isEn ? rel.musclesEn.primary : rel.muscles.primary).slice(0, 2).join(", ")}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}
          {/* 가이드 → 블로그 내부 링크 (2026-10-03, 가이드가 조회의 87%·블로그 7%) */}
          <RelatedPosts
            posts={relatedPostsForExercise(exercise, isEn)}
            prefix={prefix}
            isEn={isEn}
            source="exercise"
          />

          {/* Cross-link to Nutrition */}
          <div className="mt-6 bg-white border border-gray-100 rounded-xl p-4">
            <Link
              href={`${prefix}/guide/nutrition/meal-plans`}
              className="flex items-center justify-between text-sm hover:text-[var(--corevia-primary)] transition-colors"
            >
              <span className="text-gray-700 font-medium">
                {isEn ? "Post-workout meal plans →" : "운동 후 추천 식단 보기 →"}
              </span>
            </Link>
          </div>

          {/* Disclaimer — EEAT Trust */}
          <p className="mt-6 text-xs text-gray-400 text-center">
            {isEn
              ? "This guide is for general reference only. Consult a professional before starting a new exercise program."
              : "이 가이드는 일반적인 참고용이며, 새로운 운동 프로그램 시작 전 전문가 상담을 권장합니다."}
          </p>
        </div>
      </main>
    </>
  );
}
