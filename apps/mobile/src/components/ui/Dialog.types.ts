export type ConfirmDialogRequest = {
  readonly title: string;
  readonly message?: string;
  readonly cancelText?: string;
  readonly confirmText: string;
  readonly destructive?: boolean;
  /** Up.computer: the Android dialog's icon when `destructive`; a trash can unless it stops work. */
  readonly icon?: "delete" | "stop";
  readonly onConfirm: () => void;
  readonly onCancel?: () => void;
};

export type TextInputDialogRequest = {
  readonly title: string;
  readonly message?: string;
  readonly placeholder?: string;
  readonly initialValue: string;
  readonly cancelText?: string;
  readonly confirmText: string;
  readonly onConfirm: (value: string) => void;
  readonly onCancel?: () => void;
};

/** A confirmation its screen keeps open and can also take back, unlike one from `confirm`. */
export type ConfirmProps = Omit<ConfirmDialogRequest, "onCancel"> & {
  readonly open: boolean;
  /** Any answer closed it. */
  readonly onClose: () => void;
};
