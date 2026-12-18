/**
 * RoleToggle — a segmented control for choosing between Teacher and Student roles.
 *
 * Props:
 *  - value: 'teacher' | 'student'
 *  - onChange: (role) => void
 */
import { GraduationCap, BookOpen } from 'lucide-react'
import SegmentedControl from '../common/SegmentedControl.jsx'

export default function RoleToggle({ value, onChange }) {
  const options = [
    {
      id: 'teacher',
      label: "I'm a teacher",
      buttonId: 'role-teacher',
      icon: <GraduationCap size={15} aria-hidden="true" />,
    },
    {
      id: 'student',
      label: "I'm a student",
      buttonId: 'role-student',
      icon: <BookOpen size={15} aria-hidden="true" />,
    },
  ]

  return (
    <fieldset className="border-0 m-0 p-0">
      <legend className="block text-sm font-medium mb-2 text-charcoal">
        I am joining as
      </legend>

      <SegmentedControl
        options={options}
        value={value}
        onChange={onChange}
        ariaLabel="Select your role"
        size="md"
        fullWidth
      />
    </fieldset>
  )
}
