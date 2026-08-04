# Handoff: Добавление упражнения в активную тренировку

## Overview
Возможность добавить **своё упражнение** в текущую тренировку сверх запрограммированных. Два элемента одного потока:
1. **Кнопка «Добавить упражнение»** — пунктирная строка внизу списка на экране активной тренировки (`app/workout/[id]/index.tsx`), между последним упражнением и синей кнопкой «Завершить тренировку».
2. **Экран поиска** (push над сессией) — поиск по каталогу, мультивыбор через «+», нижняя кнопка «Добавить N в тренировку». Выбранные упражнения дописываются в конец списка сессии как невыполненные.

> Выбор **только из существующего каталога** (~870 движений). Создание пользовательских упражнений («своё, которого нет в базе») **в объём не входит** — в схеме нет таблицы кастомных упражнений, а в `PRODUCT.md` ручной билдер помечен как non-goal.

## About the Design Files
`Добавление упражнения.dc.html` — **дизайн-референс в HTML** (кликабельный прототип, НЕ код для копирования). Открыть в браузере: блок **1a** — кнопка в контексте списка; блок **1b** — интерактивный экран поиска (печать в поле фильтрует, «+» отмечает, счётчик на нижней кнопке живой). Задача — **воспроизвести эти экраны в кодовой базе** (React Native / Expo / TypeScript) через существующие примитивы `src/components/ui/*`, токены `src/theme/tokens.ts` и строки i18n. Никакого нового CSS/HTML. SVG в прототипе — эскизы формы иконок, не финальные ассеты.

## Fidelity
**High-fidelity** по токенам, структуре, копирайту и поведению. Иконки (`+`, лупа, галочка, шеврон «назад», штанга-плейсхолдер) — брать из существующих `src/components/ui/*Icon` (см. ниже), не рисовать заново.

---

## Файлы, которые меняются / добавляются
- `app/workout/[id]/index.tsx` — **изменить**: добавить пунктирную кнопку «Добавить упражнение» в конце списка упражнений, перед `<Button label={t('workout:finishWorkout')} />`. Показывать только когда `!isReadOnly` (та же логика, что у «Завершить»).
- **Новый** `app/workout/[id]/add.tsx` — экран поиска (push-роут над сессией).
- `src/features/workout/api.ts` + `useWorkoutSession` — **новая мутация** `addWorkoutExercises(sessionId, exerciseIds: string[])`: append в конец сессии, `completed: false`, цель (`targetSets`/`targetReps`) из дефолтов группы (как при генерации тренировки).
- Переиспользовать `src/features/exercises/hooks/useExerciseCatalog.ts` (из таба «Упражнения») в режиме выбора — не дублировать поиск.
- `src/i18n/locales/{ru,en}/workout.json` — новые ключи (см. i18n ниже).
- **Не трогаем**: активную карточку подхода, `ExerciseRow`, экран деталей упражнения, схему `exercises`/`exerciseMuscles`.

## Design Tokens (источник истины: `src/theme/tokens.ts`)
- **colors**: background `#0B0D0C`, surface `#161A18`, surfaceRaised `#20241F`, border `#2B302C`, textPrimary `#F3F7F1`, textSecondary `#9BA39C`, textTertiary `#616860`, primary `#3B82F6`, primaryMuted `rgba(59,130,246,0.16)`, onPrimary `#FFFFFF`
- **radii**: card 12, pill 999 · **spacing**: xs 4, sm 8, md 12, lg 16, xl 24, xxxl 48
- **typography**: display 40/700, title 20/600, body 16/400, caption 13/400
- Примитивы: `Text`, `Button`, `Card`, `Pressable`, `Skeleton`. Иконки: `SearchIcon`, `CloseIcon`, `CheckIcon`, `BarbellIcon` уже есть; нужен **`PlusIcon`** и **`ChevronLeftIcon`** — если их нет в `src/components/ui/`, добавить по образцу существующих (stroke 2–2.4, `currentColor`).

---

## Экран 1a — кнопка «Добавить упражнение» (изменение существующего экрана)
**Расположение:** в `WorkoutScreen`, внутри `ScrollView`, сразу после `session.exercises.map(...)` и **перед** блоком с `<Button label={t('workout:finishWorkout')} />`. Обёртка `marginTop: spacing.sm` (как у кнопки «Завершить»).

**Вид (Pressable):**
- Раскладка: `flexDirection: 'row'`, `alignItems: 'center'`, `justifyContent: 'center'`, `gap: spacing.sm`.
- `borderWidth: 1.5`, `borderStyle: 'dashed'`, `borderColor: colors.border`, `borderRadius: radii.card`.
- `paddingVertical: 15` (высота ≥52px — тап-цель).
- Фон прозрачный (никакой заливки — акцент бережём для «Завершить»).
- Внутри: `PlusIcon` size 18 `color={colors.textSecondary}` + `Text variant="body"` `color="textSecondary"` `fontWeight:'600'` = **«Добавить упражнение»**.
- `onPress`: `router.push(\`/workout/${sessionId}/add\`)`.
- Показывать только при `!isReadOnly`.

## Экран 2 — 1b, поиск упражнения (новый роут `add.tsx`)
Тёмный экран, `backgroundColor: colors.background`, `StatusBar style="light"`. Структура сверху вниз:

**Закреплённая шапка** (`paddingTop: 64`, `paddingHorizontal: spacing.lg`, нижняя граница `1px solid #181C1A`):
1. Строка: кнопка «назад» (квадрат 34×34, `surface`, `border` 1px, radius 10, `ChevronLeftIcon` 18 `textPrimary`; `onPress: router.back()`) + блок заголовка:
   - `Text variant="title"` (20/700) — **«Добавить упражнение»**.
   - `Text variant="caption" color="textTertiary"` — контекст: **«В тренировку „{название}“ · сейчас {N} упражнений»** (название группы/ротации сессии + текущее число `session.exercises.length`).
2. Поле поиска: `surface`, radius `card`, `paddingHorizontal: md`, `paddingVertical: sm`. Слева `SearchIcon` 17 `textTertiary`; `TextInput` (`color: textPrimary`, 15px, placeholder **«Название упражнения»** `textTertiary`); справа при непустом вводе — `CloseIcon` 16 для очистки. Рамка `primary` при фокусе или непустом запросе, иначе `border`.

**Счётчик результатов:** `paddingHorizontal: lg`, `caption`/`textTertiary`: **«{N} упражнени…»** (плюрализация ru — использовать `tCount`).

**Список (виртуализированный, `FlashList`/`FlatList`, `useExerciseCatalog`):** строка = `Pressable`, `flexDirection: 'row'`, `alignItems: 'center'`, `gap: md`, `paddingVertical: sm`, minHeight 60, radius `card`. Фон строки: `rgba(59,130,246,0.10)` если отмечена, иначе прозрачный.
- Миниатюра 44×44, radius 10, `surface` + `border`, картинка упражнения (`getExerciseImages(id)[0]`) или `BarbellIcon` 22 `textTertiary` как fallback.
- Центр: название (`body`/600, `numberOfLines={1}`, ellipsis) + мета (`caption`/`textTertiary`, целевые мышцы через запятую из `exerciseMuscles`).
- Справа — круглая кнопка-состояние 30×30, radius pill:
  - **не выбрано**: фон прозрачный, `border` 1px, `PlusIcon` 16 `textSecondary`.
  - **выбрано**: фон `primary`, `CheckIcon` 15 `onPrimary`.
- **Тап по всей строке** переключает выбор (не только по кружку). Повторный тап снимает. Переходов на детали отсюда нет.

**Пустое состояние** (`empty`, нет результатов): по центру `body`/`textSecondary` «Ничего не найдено» + `caption`/`textTertiary` «Проверьте написание названия упражнения.»

**Закреплённая нижняя панель** (`borderTop 1px #181C1A`, `paddingHorizontal: lg`, `paddingVertical` до safe-area): одна кнопка на всю ширину, radius `card`, `paddingVertical: 15`:
- **0 выбрано**: фон `surface`, текст `textTertiary` «Добавить упражнение», действие заблокировано.
- **≥1 выбрано**: фон `primary`, текст `onPrimary` **«Добавить {N} упражнени…»** (плюрализация). Тап вызывает `addWorkoutExercises(sessionId, [...selectedIds])` и `router.back()` — новые упражнения появляются в конце списка сессии.

## Interactions & Behavior
- **1a → 1b**: тап по пунктирной кнопке → `router.push('/workout/[id]/add')`.
- **Поиск**: фильтр по локализованному имени (`LIKE`, через `useExerciseCatalog`); каталог виртуализирован (870 строк нельзя рендерить разом).
- **Мультивыбор**: локальный `Set<string>` выбранных `exerciseId`; тап по строке toggle; счётчик на нижней кнопке = размер сета.
- **Коммит**: `addWorkoutExercises` дописывает выбранные в конец `session.exercises` (`completed:false`), затем `router.back()`. Не дублировать уже присутствующие в сессии (по желанию — помечать «уже в тренировке» и блокировать «+»).
- **Read-only**: на завершённой тренировке (`isReadOnly`) кнопки «Добавить» нет.

## State Management
- `add.tsx`: `query: string`, `selected: Set<string>` (id упражнений). `useExerciseCatalog(user?.id)` даёт items/поиск/пагинацию.
- Сессия: мутация через `useWorkoutSession` (`addWorkoutExercises`), инвалидация/рефетч сессии по существующему паттерну (см. `logSet`/`swapExercise` в `api.ts`).

## i18n (добавить в `src/i18n/locales/{ru,en}/workout.json`)
- `addExercise` — «Добавить упражнение» / «Add exercise»
- `addTitle` — «Добавить упражнение» / «Add exercise» (заголовок экрана)
- `addContext` — «В тренировку „{{name}}“ · сейчас {{count}} упражнений» / «To “{{name}}” · {{count}} exercises now»
- `addSearchPlaceholder` — «Название упражнения» / «Exercise name»
- `addCommit_one/few/many/other` — «Добавить {{count}} упражнение/упражнения/упражнений» / «Add {{count}} exercise(s)» (плюрализация; при 0 — вариант-заглушка «Добавить упражнение»)
- `addEmptyTitle` / `addEmptyHint` — «Ничего не найдено» / «Проверьте написание названия упражнения.»
- Счётчик результатов и метки мышц — переиспользовать существующие ключи каталога (`catalog:count`, `muscleGroups.json`).

## Design Tokens (сводка значений)
- Цвета — см. блок Design Tokens выше (всё из `tokens.ts`, новых не вводить).
- Пунктирная кнопка: `1.5px dashed #2B302C`, radius 12, `paddingVertical 15`, иконка+текст `#9BA39C`.
- Кружок «+»/галочка: 30×30 pill; выбран — `#3B82F6` + белая галочка; не выбран — прозрачный + `#2B302C` рамка + `#9BA39C` плюс.
- Нижняя кнопка активна — `#3B82F6`/белый текст; неактивна — `#161A18`/`#616860`.

## Assets
Иконки берутся из `src/components/ui/*` (`SearchIcon`, `CloseIcon`, `CheckIcon`, `BarbellIcon`). Добавить при отсутствии: `PlusIcon`, `ChevronLeftIcon`. Миниатюры упражнений — существующий `getExerciseImages(id)` (`db/seed/imageMap.generated`). Новых графических ассетов не требуется.

## Принципы (из CLAUDE.md / tokens.ts)
- Тёмная тема dark-first; единственный интерактивный акцент — синий. Новых цветов не вводить; зелёный не использовать (он зарезервирован под прогресс/логи подходов).
- Тап-цели ≥44px (строки, кружки «+», кнопки, «назад»).
- Все строки — через i18n (ru + en), с плюрализацией для счётчиков.
- Устойчивость к данным: отсутствие картинки → `BarbellIcon`; неизвестная мышца не роняет строку.

## Files (в этом бандле)
- `Добавление упражнения.dc.html` — кликабельный прототип: **1a** (кнопка в контексте) + **1b** (интерактивный экран поиска). Реализовать оба.
- `support.js` — рантайм прототипа (нужен только чтобы открыть .dc.html в браузере; в продакшн не переносить).
