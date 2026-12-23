import '../db/database.dart';

class ScheduleService {
  final AppDatabase appDb;

  ScheduleService(this.appDb);

  /// Generates upcoming events from active recurring schedules.
  /// Idempotent via UNIQUE(recurring_schedule_id, event_date).
  /// Returns number of newly created events.
  int generateUpcomingEvents({DateTime? referenceDate}) {
    final now = referenceDate ?? DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final globalEffectiveStr = appDb.getSetting('schedule_effective_from') ?? AppDatabase.formatDate(today);
    final globalEffective = DateTime.tryParse(globalEffectiveStr) ?? today;
    final defaultWeeksAhead = int.tryParse(appDb.getSetting('default_weeks_ahead') ?? '') ?? 4;

    final schedules = appDb.db.select('''
      SELECT * FROM recurring_schedules
      WHERE is_active = 1
      ORDER BY id ASC
    ''');

    var createdCount = 0;

    appDb.inTransaction(() {
      for (final s in schedules) {
        final scheduleId = s['id'] as int;
        final title = s['title'] as String;
        final dayOfWeek = s['day_of_week'] as int; // 1 = Monday .. 7 = Sunday
        final startTime = s['start_time'] as String;
        final endTime = s['end_time'] as String;
        final venueId = s['venue_id'] as int;
        final maxPlayers = s['max_players'] as int;
        final note = s['note'] as String;
        final scheduleEffective = DateTime.tryParse(s['effective_from'] as String) ?? today;
        final weeksAhead = (s['weeks_ahead'] as int?) ?? defaultWeeksAhead;

        var startDate = today.isAfter(scheduleEffective) ? today : scheduleEffective;
        if (globalEffective.isAfter(startDate)) {
          startDate = globalEffective;
        }
        final effectiveWeeks = weeksAhead < 1 ? 1 : weeksAhead;
        final rollingEnd = today.add(Duration(days: effectiveWeeks * 7));
        final futureScheduleEnd = startDate.add(Duration(days: effectiveWeeks * 7 - 1));
        final endDate = rollingEnd.isAfter(futureScheduleEnd) ? rollingEnd : futureScheduleEnd;

        // Find first matching day_of_week >= startDate
        var delta = dayOfWeek - startDate.weekday;
        if (delta < 0) delta += 7;
        var cursor = startDate.add(Duration(days: delta));

        while (!cursor.isAfter(endDate)) {
          final eventDate = AppDatabase.formatDate(cursor);
          final existing = appDb.db.select(
            'SELECT id FROM events WHERE recurring_schedule_id = ? AND event_date = ?',
            [scheduleId, eventDate],
          );
          if (existing.isEmpty) {
            final nowIso = AppDatabase.nowIso();
            appDb.db.execute(
              '''
              INSERT OR IGNORE INTO events
              (recurring_schedule_id, title, event_date, start_time, end_time, venue_id, max_players, status, admin_note, is_custom_override, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, 0, ?, ?)
              ''',
              [
                scheduleId,
                title,
                eventDate,
                startTime,
                endTime,
                venueId,
                maxPlayers,
                note,
                nowIso,
                nowIso,
              ],
            );
            if (appDb.db.updatedRows > 0) {
              createdCount++;
            }
          }
          cursor = cursor.add(const Duration(days: 7));
        }
      }
    });

    return createdCount;
  }
}
