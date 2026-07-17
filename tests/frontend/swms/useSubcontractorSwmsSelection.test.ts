import { renderHook, act } from '@testing-library/react';
import { useSubcontractorSwmsSelection } from '@/swms/hooks/useSubcontractorSwmsSelection';

describe('useSubcontractorSwmsSelection', () => {
  it('starts with nothing selected', () => {
    const { result } = renderHook(() => useSubcontractorSwmsSelection([1, 2, 3]));
    expect(result.current.selected.size).toBe(0);
    expect(result.current.allSelected).toBe(false);
  });

  it('toggle adds and removes an id', () => {
    const { result } = renderHook(() => useSubcontractorSwmsSelection([1, 2, 3]));
    act(() => result.current.toggle(2));
    expect([...result.current.selected]).toEqual([2]);
    act(() => result.current.toggle(2));
    expect(result.current.selected.size).toBe(0);
  });

  it('toggleAll selects everything then clears on second call', () => {
    const { result } = renderHook(() => useSubcontractorSwmsSelection([1, 2, 3]));
    act(() => result.current.toggleAll());
    expect(result.current.selected.size).toBe(3);
    expect(result.current.allSelected).toBe(true);
    act(() => result.current.toggleAll());
    expect(result.current.selected.size).toBe(0);
  });

  it('clear empties the selection', () => {
    const { result } = renderHook(() => useSubcontractorSwmsSelection([1, 2, 3]));
    act(() => result.current.toggle(1));
    act(() => result.current.clear());
    expect(result.current.selected.size).toBe(0);
  });

  it('drops ids that disappear from the list (e.g. after delete/refetch)', () => {
    const { result, rerender } = renderHook(
      ({ ids }) => useSubcontractorSwmsSelection(ids),
      { initialProps: { ids: [1, 2, 3] } },
    );
    act(() => result.current.toggle(2));
    expect([...result.current.selected]).toEqual([2]);
    rerender({ ids: [1, 3] });
    expect(result.current.selected.size).toBe(0);
  });
});
