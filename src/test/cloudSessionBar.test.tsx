// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CloudSessionBar } from '../components/AgentsView/CloudSessionBar';

afterEach(cleanup);

it('drops the message about a wrong address as soon as the address changes', () => {
  const onOpen = vi.fn(async () => {});
  render(<CloudSessionBar onOpen={onOpen} />);
  const box = screen.getByRole('textbox');
  fireEvent.change(box, { target: { value: 'https://example.org/x' } });
  fireEvent.submit(box);
  expect(screen.getByText(/claude\.ai\/code\/…/)).toBeTruthy();
  fireEvent.change(box, { target: { value: '' } });
  expect(screen.queryByText(/claude\.ai\/code\/…/)).toBeNull();
  expect(onOpen).not.toHaveBeenCalled();
});
