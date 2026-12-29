import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon, Rect } from 'react-native-svg';
import { COLORS } from '../constants/gameData';
import { ActiveRandomEvent, RandomEventType } from '../types/game';

interface EventBannerHudProps {
  activeEvent: ActiveRandomEvent | null;
  playerX: number;
  playerY: number;
  comboCount: number;
  isOverdrive: boolean;
  overdriveTimeLeftMs: number;
}

const EventVectorIcon: React.FC<{ type: RandomEventType; color: string }> =
  React.memo(({ type, color }) => (
    <Svg width={22} height={22} viewBox="0 0 22 22">
      {type === 'airdrop' && (
        <>
          <Rect
            x={4}
            y={9}
            width={14}
            height={10}
            rx={2}
            fill="none"
            stroke={color}
            strokeWidth={1.8}
          />
          <Line x1={11} y1={3} x2={11} y2={9} stroke={color} strokeWidth={1.6} />
          <Line x1={5} y1={5} x2={17} y2={5} stroke={color} strokeWidth={1.8} />
        </>
      )}
      {type === 'blood_moon' && (
        <>
          <Circle cx={11} cy={11} r={7.5} fill="none" stroke={color} strokeWidth={1.8} />
          <Circle cx={11} cy={11} r={3.5} fill={color} />
        </>
      )}
      {type === 'bounty' && (
        <>
          <Circle cx={11} cy={11} r={7} fill="none" stroke={color} strokeWidth={1.8} />
          <Line x1={11} y1={2} x2={11} y2={20} stroke={color} strokeWidth={1.4} />
          <Line x1={2} y1={11} x2={20} y2={11} stroke={color} strokeWidth={1.4} />
        </>
      )}
      {type === 'artillery' && (
        <>
          <Polygon
            points="11,3 19,18 3,18"
            fill="none"
            stroke={color}
            strokeWidth={1.8}
          />
          <Line x1={11} y1={8} x2={11} y2={13} stroke={color} strokeWidth={1.8} />
          <Circle cx={11} cy={15.5} r={1} fill={color} />
        </>
      )}
      {type === 'overcharge' && (
        <Polygon
          points="13,2 5,12 11,12 9,20 17,10 11,10"
          fill={color}
        />
      )}
      {type === 'barrel_convoy' && (
        <>
          <Rect
            x={5}
            y={4}
            width={12}
            height={14}
            rx={2.5}
            fill="none"
            stroke={color}
            strokeWidth={1.8}
          />
          <Line x1={5} y1={9} x2={17} y2={9} stroke={color} strokeWidth={1.4} />
          <Line x1={5} y1={13} x2={17} y2={13} stroke={color} strokeWidth={1.4} />
        </>
      )}
    </Svg>
  ));

export const EventBannerHud: React.FC<EventBannerHudProps> = React.memo(
  ({
    activeEvent,
    playerX,
    playerY,
    comboCount,
    isOverdrive,
    overdriveTimeLeftMs,
  }) => {
    const hasObjectivePoint =
      activeEvent &&
      typeof activeEvent.targetX === 'number' &&
      typeof activeEvent.targetY === 'number';

    let distMeters = 0;
    let arrowDeg = 0;
    if (hasObjectivePoint && activeEvent) {
      const dx = activeEvent.targetX! - playerX;
      const dy = activeEvent.targetY! - playerY;
      distMeters = Math.round(Math.hypot(dx, dy) / 5);
      arrowDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    }

    const timeSec = activeEvent
      ? Math.max(0, Math.ceil(activeEvent.timeLeftMs / 1000))
      : 0;
    const progressPct = activeEvent
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((activeEvent.timeLeftMs / activeEvent.maxDurationMs) * 100)
          )
        )
      : 0;

    return (
      <View pointerEvents="none" style={styles.container}>
        {/* Live Combo & Overdrive Status Row */}
        {(comboCount >= 2 || isOverdrive) && (
          <View style={styles.comboRow}>
            {comboCount >= 2 && (
              <View style={styles.comboPill}>
                <Text style={styles.comboLabel}>СЕРИЯ</Text>
                <Text style={styles.comboValue}>×{comboCount}</Text>
              </View>
            )}
            {isOverdrive && (
              <View style={[styles.comboPill, styles.overdrivePill]}>
                <Text style={[styles.comboLabel, { color: '#FDE047' }]}>
                  ФОРСАЖ
                </Text>
                <Text style={[styles.comboValue, { color: '#FDE047' }]}>
                  {(overdriveTimeLeftMs / 1000).toFixed(1)}с
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Active Random Event Tactical Alert Banner */}
        {activeEvent && (
          <View
            style={[
              styles.eventCard,
              { borderColor: `${activeEvent.accentColor}66` },
            ]}
          >
            <View style={styles.eventMainRow}>
              <View
                style={[
                  styles.iconBadge,
                  { backgroundColor: `${activeEvent.accentColor}1F` },
                ]}
              >
                <EventVectorIcon
                  type={activeEvent.type}
                  color={activeEvent.accentColor}
                />
              </View>

              <View style={{ flex: 1 }}>
                <View style={styles.eventHeaderLine}>
                  <Text
                    style={[
                      styles.eventKicker,
                      { color: activeEvent.accentColor },
                    ]}
                  >
                    СОБЫТИЕ · {timeSec}с
                  </Text>
                  {hasObjectivePoint && (
                    <View style={styles.dirChip}>
                      <Svg
                        width={12}
                        height={12}
                        viewBox="0 0 12 12"
                        style={{
                          transform: [{ rotate: `${arrowDeg}deg` }],
                        }}
                      >
                        <Polygon
                          points="11,6 2,2 4.5,6 2,10"
                          fill={activeEvent.accentColor}
                        />
                      </Svg>
                      <Text
                        style={[
                          styles.dirText,
                          { color: activeEvent.accentColor },
                        ]}
                      >
                        {distMeters} м
                      </Text>
                    </View>
                  )}
                </View>

                <Text style={styles.eventTitle} numberOfLines={1}>
                  {activeEvent.title}
                </Text>
                <Text style={styles.eventSubtitle} numberOfLines={1}>
                  {activeEvent.subtitle}
                </Text>
              </View>
            </View>

            {/* Event Timer / Capture Progress Bar */}
            <View style={styles.timerTrack}>
              <View
                style={[
                  styles.timerFill,
                  {
                    width: `${
                      activeEvent.captureProgress &&
                      activeEvent.captureProgress > 0
                        ? Math.round(activeEvent.captureProgress * 100)
                        : progressPct
                    }%`,
                    backgroundColor: activeEvent.accentColor,
                  },
                ]}
              />
            </View>
          </View>
        )}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  comboRow: {
    flexDirection: 'row',
    gap: 8,
  },
  comboPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(13, 17, 24, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.45)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  overdrivePill: {
    borderColor: 'rgba(245, 158, 11, 0.7)',
    backgroundColor: 'rgba(42, 26, 8, 0.88)',
  },
  comboLabel: {
    color: COLORS.accentCyan,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  comboValue: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  eventCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: 'rgba(13, 17, 24, 0.92)',
    borderRadius: 14,
    borderWidth: 1,
    padding: 9,
  },
  eventMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventHeaderLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eventKicker: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.1,
    fontVariant: ['tabular-nums'],
  },
  dirChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dirText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  eventTitle: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 1,
  },
  eventSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 10,
    marginTop: 1,
  },
  timerTrack: {
    width: '100%',
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
    marginTop: 7,
  },
  timerFill: {
    height: '100%',
    borderRadius: 1.5,
  },
});
