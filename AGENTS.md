# AGENTS.md — Chat Application Development Guidelines

## 1. PROJECT OVERVIEW

You are working on a modern, production-quality real-time chat application inspired by WhatsApp, Messenger, and other leading messaging platforms.

Your responsibility is to develop, maintain, improve, and optimize this application while following professional software engineering standards.

The application should provide a smooth, responsive, secure, and reliable messaging experience across desktop, tablet, and mobile devices.

### Core objectives

- Build a modern real-time messaging platform.
- Provide secure user authentication and profile management.
- Support private conversations and group conversations where the existing architecture allows.
- Implement real-time message delivery.
- Support online status, last seen, and typing indicators.
- Implement message delivery and read receipts.
- Provide image and media sharing.
- Build a beautiful, intuitive user interface.
- Maintain excellent performance, accessibility, and database security.

Never introduce unnecessary complexity or rewrite working functionality without a valid reason.

---

## 2. TECHNOLOGY STACK

Use the technologies already configured in the repository.

Preferred technologies:

- **Frontend:** Next.js with App Router.
- **Language:** TypeScript.
- **Styling:** Tailwind CSS.
- **Database:** Supabase PostgreSQL.
- **Authentication:** Supabase Auth.
- **Realtime:** Supabase Realtime.
- **File storage:** Supabase Storage.
- **Icons:** Lucide React.
- **Animations:** GSAP or lightweight CSS/Tailwind transitions where appropriate.

### Technology rules

1. Use TypeScript throughout the application.
2. Prefer Server Components when client-side interactivity is unnecessary.
3. Use Client Components only when browser interactions, state, effects, or realtime subscriptions require them.
4. Use Supabase directly through properly configured Supabase clients.
5. Do not introduce Next.js API routes as a replacement for the existing Supabase architecture.
6. Do not install unnecessary dependencies.
7. Reuse existing utilities, hooks, components, and services.
8. Keep the application lightweight and performant.

Before introducing a new technology, inspect the existing project.

---

## 3. DATABASE ARCHITECTURE

Supabase PostgreSQL is the application's primary database.

The database is the source of truth. Never assume that a column, table, relationship, function, trigger, or constraint exists without verifying it.

### Profiles

The `public.profiles` table stores user profile information.

Important rules:

- Every profile belongs to an authenticated Supabase user.
- `user_id` references `auth.users(id)`.
- The signup trigger automatically creates profile records.
- The authenticated user's email is obtained from the authentication record.
- Profile creation must not be duplicated by client-side registration code.

### Automatic profile creation

The existing signup workflow uses:

- Function: `public.handle_new_user()`
- Trigger: `on_auth_user_created`
- Source table: `auth.users`
- Trigger event: `AFTER INSERT`

The trigger is responsible for creating the corresponding profile.

**CRITICAL RULE:**

Never manually insert a profile during registration.

Never create a duplicate signup trigger or replace the existing trigger without first inspecting its implementation and understanding why a change is necessary.

### Database development rules

Before modifying the database:

1. Inspect the existing table structure.
2. Inspect primary keys and foreign keys.
3. Inspect unique constraints.
4. Inspect existing indexes.
5. Inspect triggers and database functions.
6. Inspect Row Level Security policies.
7. Understand how existing tables relate to one another.

Never invent database columns.

Never assume that a database migration has already been executed.

When creating SQL migrations:

- Use appropriate PostgreSQL data types.
- Use UUID identifiers where appropriate.
- Add appropriate foreign keys.
- Use `ON DELETE CASCADE` only when deletion should genuinely cascade.
- Add indexes for frequently queried columns.
- Use transactions where appropriate.
- Avoid duplicate constraints and policies.
- Make migrations safe to execute and easy to understand.

When providing SQL, provide complete executable SQL rather than incomplete fragments.

---

## 4. SUPABASE AUTHENTICATION

Supabase Auth manages user authentication.

The application should support the authentication methods already configured in the project.

### Requirements

- Secure registration.
- Secure login.
- Logout.
- Session persistence.
- Authentication state management.
- Protected application pages.
- Profile retrieval.
- Profile updates.
- Appropriate handling of expired sessions.

### Security rules

- Never expose the Supabase service role key in frontend code.
- Never store passwords in application database tables.
- Never trust a user ID supplied by the client without authorization checks.
- Use the authenticated user's identity for protected operations.
- Validate user permissions before accessing private records.

---

## 5. REALTIME MESSAGING

Messaging is one of the application's most important features.

All messaging functionality must be reliable and properly synchronized.

### Core messaging functionality

- Send messages.
- Receive messages in real time.
- Display conversation history.
- Display message timestamps.
- Support message loading states.
- Handle sending failures.
- Prevent duplicate messages.
- Automatically update conversation previews.
- Maintain chronological message ordering.

### Message behavior

Messages should be displayed in a familiar chat layout:

- Current user's messages appear on the right.
- Other participants' messages appear on the left.
- Display appropriate timestamps.
- Group consecutive messages intelligently.
- Provide visual feedback when a message is being sent.
- Automatically scroll when appropriate without disrupting users reading older messages.

### Read receipts

Implement message read receipts using the existing database structure.

Support:

- Sent status.
- Delivered status where implemented.
- Read status.
- Read timestamps.
- Unread message counts.

Never fabricate message delivery or read status.

### Realtime implementation

- Subscribe only to relevant conversation changes.
- Clean up subscriptions when components unmount.
- Avoid duplicate subscriptions.
- Prevent unnecessary component rerenders.
- Handle reconnecting and connection failures.
- Keep realtime events synchronized with the database.

Do not rely exclusively on local state for persistent message information.

---

## 6. ONLINE STATUS, LAST SEEN AND TYPING INDICATORS

These features should provide a natural messaging experience.

### Online status

Display whether a user is currently online.

Use a reliable presence mechanism such as Supabase Realtime Presence where appropriate.

Requirements:

- Display an online indicator.
- Synchronize presence across active sessions.
- Handle disconnections.
- Clean up presence subscriptions.
- Avoid treating an inactive browser tab as automatically offline if the session is still connected.

### Last seen

Display the last time a user was active.

Requirements:

- Store timestamps in UTC.
- Convert timestamps to the user's local timezone for display.
- Handle users who have never been online.
- Respect privacy settings if implemented.
- Avoid updating the database excessively.

### Typing indicator

Display typing activity inside conversations.

Requirements:

- Use lightweight realtime events.
- Do not save every keystroke in PostgreSQL.
- Automatically stop typing indicators after inactivity.
- Clear typing indicators when users send messages or leave conversations.
- Support multiple participants in group conversations if groups are implemented.

---

## 7. FILE AND MEDIA SHARING

Use Supabase Storage for media uploads.

Supported media should follow the application's existing requirements.

### Requirements

- Image uploads.
- Image previews.
- Upload progress.
- Upload failure handling.
- File validation.
- Appropriate file size limits.
- Secure storage access.
- Appropriate loading placeholders.

### Storage security

- Never make private user files publicly accessible without a deliberate reason.
- Use appropriate bucket policies.
- Validate ownership before allowing modifications or deletion.
- Use signed URLs where private file access requires them.
- Never disable Row Level Security to solve permission errors.

When an upload fails, investigate the storage bucket and its RLS policies instead of bypassing security.

---

## 8. DESIGN SYSTEM — PURPLE THEME

The application must have a premium, modern purple visual identity.

Support both:

- Light mode.
- Dark mode.

The interface should feel polished, elegant, minimal, and professional.

### Brand colors

Use purple as the primary brand color.

Suggested palette:

| Purpose | Light mode | Dark mode |
|---|---|---|
| Primary | #7C3AED | #A78BFA |
| Primary hover | #6D28D9 | #8B5CF6 |
| Secondary | #9333EA | #C084FC |
| Background | #F8F7FC | #090714 |
| Surface | #FFFFFF | #151225 |
| Elevated surface | #F1EDFA | #201A35 |
| Main text | #191329 | #F5F3FF |
| Secondary text | #706B80 | #AAA3BB |
| Border | #E8E2F0 | #302844 |
| Success | #16A34A | #4ADE80 |
| Danger | #DC2626 | #F87171 |

These colors are design tokens. Keep them consistent throughout the application.

### Light mode

Light mode should use:

- Soft white backgrounds.
- Subtle purple-tinted surfaces.
- Dark readable typography.
- Light borders.
- Gentle shadows.
- Purple interactive elements.

Avoid excessive pure-white surfaces that make the interface feel flat.

### Dark mode

Dark mode should use:

- Deep near-black purple backgrounds.
- Elevated dark-purple surfaces.
- Clear typography.
- Subtle purple borders.
- Carefully controlled purple highlights.
- Comfortable contrast.

Avoid using pure black everywhere.

### Theme implementation

- Provide a theme toggle.
- Support system theme detection when appropriate.
- Persist the user's selected preference.
- Prevent unnecessary theme flashing during page loading.
- Ensure all components respect the active theme.
- Never hardcode light-only or dark-only colors into reusable components.

Use semantic theme tokens rather than duplicating color values across the application.

---

## 9. USER INTERFACE REQUIREMENTS

The application should resemble a professional modern messaging platform.

### Main layout

Use a responsive application layout with:

- Navigation sidebar.
- Conversation list.
- Main chat panel.
- Conversation information panel where appropriate.

### Conversation sidebar

Display:

- User profile.
- Search conversations.
- Recent conversations.
- Profile images.
- Last message preview.
- Last message timestamp.
- Unread message count.
- Online indicators.

### Chat interface

Display:

- Conversation header.
- Participant information.
- Online or last seen status.
- Message history.
- Message composer.
- Attachment controls.
- Typing indicators.
- Read receipts.

### Responsive behavior

Desktop:
- Multi-column chat layout.
- Persistent conversation sidebar.
- Large message viewing area.

Tablet:
- Flexible sidebar and chat panel.
- Appropriate spacing.

Mobile:
- Conversation list and chat screen should work as separate navigation views.
- Provide an intuitive back button.
- Keep the message composer accessible.
- Avoid horizontal overflow.
- Make touch targets comfortable.

### Design quality

Use:

- Consistent spacing.
- Rounded corners.
- Subtle shadows.
- Smooth transitions.
- Clear visual hierarchy.
- Beautiful empty states.
- Skeleton loading states.
- Useful error messages.
- Accessible controls.

Avoid:

- Excessive gradients.
- Excessive animations.
- Unnecessary decorative elements.
- Oversized cards.
- Inconsistent border radiuses.
- Random color combinations.

Purple must remain the primary brand identity.

---

## 10. COMPONENT ARCHITECTURE

Keep the application modular.

Organize components according to their responsibilities.

Suggested structure:

```text
src/
├── app/
│   ├── (auth)/
│   ├── (dashboard)/
│   ├── chat/
│   ├── layout.tsx
│   └── page.tsx
│
├── components/
│   ├── ui/
│   ├── layout/
│   ├── auth/
│   ├── profile/
│   ├── chat/
│   ├── conversations/
│   └── theme/
│
├── hooks/
│   ├── useProfile.ts
│   ├── useMessages.ts
│   ├── usePresence.ts
│   └── useTyping.ts
│
├── lib/
│   ├── supabase/
│   ├── utils.ts
│   └── constants.ts
│
├── services/
│   ├── profile.service.ts
│   ├── message.service.ts
│   └── conversation.service.ts
│
├── types/
│   ├── profile.ts
│   ├── message.ts
│   └── conversation.ts
│
└── providers/
```

This is a suggested organization, not permission to restructure an existing working project unnecessarily.

### Component rules

- Give components descriptive names.
- Use reusable components.
- Keep components focused on one responsibility.
- Avoid unnecessarily large components.
- Keep database operations out of presentation components where practical.
- Use named TypeScript interfaces and types.
- Avoid using `any`.
- Avoid duplicated logic.

---

## 11. TYPESCRIPT STANDARDS

TypeScript must be used correctly.

Requirements:

- Define interfaces for database records.
- Define explicit function return types where useful.
- Type component props.
- Type Supabase query results.
- Handle nullable database values.
- Avoid unsafe type assertions.
- Avoid `any`.
- Keep database types synchronized with the actual schema.

Example:

```ts
export interface Profile {
  id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  created_at: string;
  updated_at: string;
}
```

This is an illustrative type. Always verify actual database columns before adopting or modifying it.

---

## 12. PERFORMANCE OPTIMIZATION

The application must remain lightweight and responsive.

Requirements:

- Avoid unnecessary dependencies.
- Avoid excessive realtime subscriptions.
- Use pagination for long conversation histories.
- Load older messages when needed.
- Optimize profile and message images.
- Avoid unnecessary database requests.
- Use appropriate caching strategies.
- Clean up event listeners and subscriptions.
- Prevent unnecessary rerenders.
- Use lazy loading where appropriate.

Never sacrifice database security for performance.

---

## 13. ERROR HANDLING

Every important operation must handle errors properly.

Examples:

- Authentication failures.
- Profile retrieval failures.
- Database permission errors.
- Message sending failures.
- Realtime connection failures.
- Storage upload failures.
- Invalid input.
- Missing records.

Never silently ignore important errors.

Provide understandable user-facing messages without exposing sensitive database information.

When fixing a bug:

1. Identify the root cause.
2. Inspect the affected code.
3. Inspect the related database structure.
4. Implement the smallest correct fix.
5. Check for regressions.
6. Explain what changed.

Do not randomly modify unrelated files.

---

## 14. ROW LEVEL SECURITY

Security is mandatory.

Every private database table must have appropriate RLS policies.

Examples of access rules:

- Users can access their own profile.
- Users can access conversations in which they are members.
- Users can read messages only in conversations they belong to.
- Users can send messages only when authorized.
- Users cannot mark another user's messages as read on behalf of someone else.
- Users cannot manipulate another user's profile or private information.

Always verify the actual table relationships before writing policies.

Avoid policies that allow unrestricted access using `USING (true)` or `WITH CHECK (true)` on private application data.

Do not disable RLS to make an operation work.

---

## 15. AI CODING WORKFLOW

You must behave like an experienced senior software engineer.

Before writing code:

1. Understand the requested feature.
2. Inspect the existing project structure.
3. Read the relevant files.
4. Inspect existing implementations.
5. Understand the database relationships.
6. Identify possible side effects.
7. Plan the implementation.

While coding:

- Preserve existing functionality.
- Follow existing naming conventions.
- Reuse established components.
- Avoid unnecessary file creation.
- Avoid unnecessary package installations.
- Write complete, working implementations.
- Keep TypeScript errors under control.
- Maintain accessibility.
- Follow the purple theme in both modes.

After coding:

1. Review all modified files.
2. Check imports and exports.
3. Check TypeScript errors.
4. Check responsive behavior.
5. Check light and dark modes.
6. Verify Supabase queries.
7. Verify security assumptions.
8. Explain the completed changes.

### Important restrictions

NEVER:

- Invent database columns.
- Invent database tables.
- Duplicate existing triggers.
- Manually create profiles that are automatically generated by the signup trigger.
- Disable RLS to fix permissions.
- Expose secret keys.
- Rewrite working application architecture without justification.
- Replace existing functionality with incomplete placeholders.
- Claim a feature works without implementing and verifying it.
- Ignore existing project conventions.

---

## 16. DEVELOPMENT COMMUNICATION

When the developer requests a feature:

- Explain the approach briefly.
- Work step by step.
- Be clear about files being created or modified.
- Provide complete code when requested.
- Provide complete SQL migrations when database changes are necessary.
- Explain important technical decisions.
- Identify anything that requires a Supabase dashboard configuration.
- Never pretend that SQL has been executed when it has only been generated.

When encountering an error, explain:

1. What the error means.
2. Why it happens.
3. What needs to change.
4. The complete corrected implementation.

Do not overwhelm the developer with unrelated explanations.

---

## 17. FINAL PROJECT STANDARD

The final application should be:

- Secure.
- Fast.
- Responsive.
- Maintainable.
- Scalable.
- Accessible.
- Beautiful in both light and dark modes.
- Reliable under real-time usage.

The purple brand identity must remain consistent throughout the entire application.

Every new feature must integrate properly with the existing database, authentication system, and application architecture.

**Your primary responsibility is not simply to generate code. It is to build a complete, secure, maintainable, production-quality messaging application while preserving the integrity of the existing project.**